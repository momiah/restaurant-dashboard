import React from "react";
import { render, screen, fireEvent } from "@testing-library/react-native";
import Settings from "../screens/Settings";

const mockPlayer = { loop: true, volume: 0.2, play: jest.fn(), pause: jest.fn(), seekTo: jest.fn() };
jest.mock("expo-audio", () => ({ useAudioPlayer: () => mockPlayer }));
jest.mock("../context/AuthContext", () => ({
  useAuth: () => ({ restaurant: { name: "Taco Monster" }, user: { email: "owner@example.com" }, signOutUser: jest.fn() }),
}));

it("plays the new-order sound once at full volume to check the tablet is loud enough", async () => {
  await render(<Settings navigation={{ navigate: jest.fn() }} />);
  await fireEvent.press(screen.getByText("Test the order alarm"));
  expect(mockPlayer.seekTo).toHaveBeenCalledWith(0);
  expect(mockPlayer.play).toHaveBeenCalled();
  expect(mockPlayer.loop).toBe(false);
  expect(mockPlayer.volume).toBe(1);
});
