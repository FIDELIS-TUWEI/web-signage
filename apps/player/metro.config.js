// Expo's default Metro config detects the pnpm workspace (hoisted node_modules)
// and watches packages/* so shared code hot-reloads. The Sentry wrapper adds
// debug IDs to bundles so crash stack traces can be symbolicated.
const { getSentryExpoConfig } = require("@sentry/react-native/metro");

module.exports = getSentryExpoConfig(__dirname);
