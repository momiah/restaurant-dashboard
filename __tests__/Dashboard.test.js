import React from "react";
import { Alert } from "react-native";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react-native";
import { ThemeProvider } from "styled-components/native";
import Dashboard from "../screens/Dashboard";
import { buildTheme } from "../theme/defaultTheme";

// --- Firestore fake: a live order feed we can push snapshots into ------------------
let mockEmit;
let mockFail;
const mockSubscribe = jest.fn();
const mockUnsubscribe = jest.fn();
const mockUpdateDoc = jest.fn(() => Promise.resolve());
const mockDisableNetwork = jest.fn(() => Promise.resolve());
const mockEnableNetwork = jest.fn(() => Promise.resolve());
jest.mock("firebase/firestore", () => ({
  collection: (_db, ...path) => ({ path: path.join("/") }),
  query: (ref) => ref,
  where: () => ({}),
  doc: (_db, ...path) => path.join("/"),
  onSnapshot: (_q, options, next, error) => {
    mockSubscribe(options);
    mockEmit = next;
    mockFail = error;
    return mockUnsubscribe;
  },
  updateDoc: (...args) => mockUpdateDoc(...args),
  serverTimestamp: () => "SERVER_TIME",
  disableNetwork: (...args) => mockDisableNetwork(...args),
  enableNetwork: (...args) => mockEnableNetwork(...args),
}));
// Capture the app-state listener so tests can bring the app back to the foreground.
let mockAppStateChange;
jest.spyOn(require("react-native").AppState, "addEventListener").mockImplementation((_type, fn) => {
  mockAppStateChange = fn;
  return { remove: jest.fn() };
});
jest.mock("../config/firebase.config", () => ({ db: {} }));
jest.mock("../context/AuthContext", () => ({ useAuth: () => ({ restaurantId: "taco-monster" }) }));

const feed = (orders, { fromCache = false } = {}) => ({
  docs: orders.map(({ id, ...data }) => ({ id, data: () => data })),
  metadata: { fromCache },
});
const paid = (id, extra) => ({ id, payment_status: "paid", restaurantId: "taco-monster", total: 10, ...extra });

const renderDashboard = () =>
  render(
    <ThemeProvider theme={buildTheme({})}>
      <Dashboard navigation={{ navigate: jest.fn() }} filter="allOrders" />
    </ThemeProvider>
  );

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
});

it("shows live paid orders by number with the next step to take", async () => {
  await renderDashboard();
  await act(() =>
    mockEmit(
      feed([
        paid("cs_1", { orderNumber: 1001, status: "placed", orderType: "Collection", name: "Ann" }),
        paid("cs_2", { orderNumber: 1002, status: "completed", orderType: "Delivery", name: "Bo" }),
        { id: "cs_3", payment_status: "pending", orderType: "Collection", name: "Abandoned" },
      ])
    )
  );
  expect(screen.getByText("#1001")).toBeTruthy();
  expect(screen.getByText("Start preparing")).toBeTruthy();
  expect(screen.queryByText("#1002")).toBeNull(); // finished: not in the live queue
  expect(screen.queryByText("Abandoned")).toBeNull(); // unpaid: never reaches the kitchen
  expect(screen.getByText("Live Orders (1)")).toBeTruthy();

  await fireEvent.press(screen.getByText("Completed"));
  expect(screen.getByText("#1002")).toBeTruthy();
  expect(screen.getByText("Delivered")).toBeTruthy();
});

it("one tap moves the order on and stamps the time", async () => {
  await renderDashboard();
  await act(() => mockEmit(feed([paid("cs_1", { orderNumber: 1001, status: "preparing", orderType: "Delivery" })])));

  await fireEvent.press(screen.getByText("Send out for delivery"));
  await waitFor(() =>
    expect(mockUpdateDoc).toHaveBeenCalledWith("orders/cs_1", {
      status: "ready",
      "statusTimes.ready": "SERVER_TIME",
    })
  );
});

it("lets the kitchen undo a mis-tap from the order details", async () => {
  await renderDashboard();
  await act(() => mockEmit(feed([paid("cs_1", { orderNumber: 1001, status: "ready", orderType: "Collection" })])));

  await fireEvent.press(screen.getByLabelText("Order #1001"));
  await fireEvent.press(screen.getByText("Undo — back to Preparing"));
  await waitFor(() =>
    expect(mockUpdateDoc).toHaveBeenCalledWith("orders/cs_1", {
      status: "preparing",
      "statusTimes.preparing": "SERVER_TIME",
    })
  );
});

it("tells the kitchen when an update fails", async () => {
  mockUpdateDoc.mockImplementationOnce(() => Promise.reject(new Error("offline")));
  jest.spyOn(console, "error").mockImplementation(() => {});
  await renderDashboard();
  await act(() => mockEmit(feed([paid("cs_1", { orderNumber: 1001, status: "placed", orderType: "Collection" })])));

  await fireEvent.press(screen.getByText("Start preparing"));
  await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith("Couldn't update order", expect.stringContaining("#1001")));
});

describe("staying live on a kitchen tablet", () => {
  const offlineText = /Offline — reconnecting/;

  it("listens for connection changes and shows when the tablet is offline", async () => {
    await renderDashboard();
    expect(mockSubscribe).toHaveBeenCalledWith({ includeMetadataChanges: true });
    await act(() => mockEmit(feed([paid("cs_1", { orderNumber: 1001 })])));
    expect(screen.queryByText(offlineText)).toBeNull();

    await act(() => mockEmit(feed([paid("cs_1", { orderNumber: 1001 })], { fromCache: true })));
    expect(screen.getByText(offlineText)).toBeTruthy();
    expect(screen.getByText("#1001")).toBeTruthy(); // last known orders stay on screen

    await act(() => mockEmit(feed([paid("cs_1", { orderNumber: 1001 })])));
    expect(screen.queryByText(offlineText)).toBeNull();
  });

  it("rings for an order paid while the Wi-Fi was down", async () => {
    await renderDashboard();
    await act(() => mockEmit(feed([paid("cs_1", { orderNumber: 1001 })])));
    await act(() => mockEmit(feed([paid("cs_1", { orderNumber: 1001 })], { fromCache: true })));
    expect(screen.queryByText("New Order Received!")).toBeNull();

    await act(() => mockEmit(feed([paid("cs_1", { orderNumber: 1001 }), paid("cs_2", { orderNumber: 1002 })])));
    expect(screen.getByText("New Order Received!")).toBeTruthy();
  });

  it("does not ring for old orders when the app starts offline", async () => {
    await renderDashboard();
    await act(() => mockEmit(feed([], { fromCache: true })));
    await act(() => mockEmit(feed([paid("cs_1", { orderNumber: 1001 })])));
    expect(screen.queryByText("New Order Received!")).toBeNull();
    expect(screen.getByText("#1001")).toBeTruthy();
  });

  it("re-opens the order feed after it fails", async () => {
    jest.useFakeTimers();
    jest.spyOn(console, "error").mockImplementation(() => {});
    try {
      await renderDashboard();
      expect(mockSubscribe).toHaveBeenCalledTimes(1);
      await act(() => mockFail(new Error("unavailable")));
      expect(screen.getByText(offlineText)).toBeTruthy();
      await act(() => jest.advanceTimersByTime(10000));
      expect(mockUnsubscribe).toHaveBeenCalled();
      expect(mockSubscribe).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });

  it("reconnects and re-opens the feed when brought back to the foreground", async () => {
    await renderDashboard();
    await act(() => mockEmit(feed([paid("cs_1", { orderNumber: 1001 })])));
    await act(async () => mockAppStateChange("background"));
    expect(mockDisableNetwork).not.toHaveBeenCalled();

    await act(async () => mockAppStateChange("active"));
    expect(mockDisableNetwork).toHaveBeenCalled();
    expect(mockEnableNetwork).toHaveBeenCalled();
    expect(mockSubscribe).toHaveBeenCalledTimes(2);

    // Orders already known before the app was backgrounded don't ring again.
    await act(() => mockEmit(feed([paid("cs_1", { orderNumber: 1001 })])));
    expect(screen.queryByText("New Order Received!")).toBeNull();
  });

  it("keeps nudging the connection while offline", async () => {
    jest.useFakeTimers();
    try {
      await renderDashboard();
      await act(() => mockEmit(feed([], { fromCache: true })));
      expect(mockDisableNetwork).not.toHaveBeenCalled();
      await act(async () => jest.advanceTimersByTime(30000));
      expect(mockDisableNetwork).toHaveBeenCalledTimes(1);
      await act(() => mockEmit(feed([])));
      await act(async () => jest.advanceTimersByTime(60000));
      expect(mockDisableNetwork).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });
});
