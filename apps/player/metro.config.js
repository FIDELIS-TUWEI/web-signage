// Expo's default Metro config detects the pnpm workspace (hoisted node_modules)
// and watches packages/* so shared code hot-reloads.
const { getDefaultConfig } = require("expo/metro-config");

module.exports = getDefaultConfig(__dirname);
