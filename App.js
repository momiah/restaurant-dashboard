import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { ActivityIndicator, View, Text } from "react-native";
import { useKeepAwake } from "expo-keep-awake";
import { ThemeProvider } from "styled-components/native";
import { useState } from "react";
import Dashboard from "./screens/Dashboard";
import Settings from "./screens/Settings";
import DeliverySettings from "./screens/DeliverySettings";
import MenuEditor from "./screens/MenuEditor";
import MenuImport from "./screens/MenuImport";
import Login from "./screens/Login";
import HomeHeader from "./components/HomeHeader/HomeHeader";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { buildTheme } from "./theme/defaultTheme";

const Stack = createNativeStackNavigator();

// A kitchen tablet sits on the counter all day: keep the screen on while an owner is
// signed in so orders stay visible and the app is never put to sleep. Signed out, the
// tablet's normal screen timeout applies.
function KeepScreenAwake() {
  useKeepAwake("signed-in-kitchen");
  return null;
}

function AuthedApp() {
  const { user, restaurant, restaurantId, loading, error } = useAuth();
  const [filter, setFilter] = useState("allOrders");
  const theme = buildTheme(restaurant?.theme);

  if (loading) {
    return (
      <Centered theme={theme}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </Centered>
    );
  }

  // Signed out, or signed in but not linked to a restaurant.
  if (!user || !restaurantId) {
    return (
      <ThemeProvider theme={theme}>
        <Login />
      </ThemeProvider>
    );
  }

  if (error) {
    return (
      <Centered theme={theme}>
        <Text>{error}</Text>
      </Centered>
    );
  }

  return (
    <ThemeProvider theme={theme}>
      <KeepScreenAwake />
      <NavigationContainer>
        <HomeHeader filter={filter} setFilter={setFilter} />
        <Stack.Navigator>
          <Stack.Screen name="Dashboard" options={{ headerShown: false }}>
            {(props) => (
              <Dashboard {...props} filter={filter} />
            )}
          </Stack.Screen>
          <Stack.Screen
            name="Menu"
            component={MenuEditor}
            options={{ headerShown: true, title: "Edit Menu" }}
          />
          <Stack.Screen
            name="MenuImport"
            component={MenuImport}
            options={{ headerShown: true, title: "Import a Menu" }}
          />
          <Stack.Screen
            name="Settings"
            component={Settings}
            options={{ headerShown: true }}
          />
          <Stack.Screen
            name="DeliverySettings"
            component={DeliverySettings}
            options={{ headerShown: true, title: "Delivery Settings" }}
          />
        </Stack.Navigator>
      </NavigationContainer>
    </ThemeProvider>
  );
}

function Centered({ children, theme }) {
  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
        backgroundColor: theme?.colors?.background || "#ffffff",
      }}
    >
      {children}
    </View>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AuthedApp />
    </AuthProvider>
  );
}
