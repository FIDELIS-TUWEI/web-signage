module.exports = {
  preset: "jest-expo",
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/src/$1",
    "^pulse-kiosk$": "<rootDir>/modules/pulse-kiosk/src/index.ts",
  },
  testMatch: ["<rootDir>/test/**/*.test.ts?(x)"],
  transformIgnorePatterns: [
    "node_modules/(?!((jest-)?react-native|@react-native(-community)?|@react-native-tvos|expo(nent)?|@expo(nent)?/.*|expo-.*|react-native-svg|@pulse/.*))",
  ],
};
