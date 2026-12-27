// metro.config.js
const { getDefaultConfig } = require("expo/metro-config");
const path = require('path');
const { FileStore } = require('metro-cache');

// "export:embed" makes the bundle inside a real iOS or Android app. The server address is
// fixed at that point, so stop rather than ship an app that cannot reach its server.
const args = process.argv;
const devFlag = args.indexOf('--dev');
const isDevBundle = devFlag !== -1 && args[devFlag + 1] !== 'false';
if (args.includes('export:embed') && !isDevBundle) {
  const url = process.env.EXPO_PUBLIC_BACKEND_URL || '';
  if (!/^https:\/\/[^/\s]+\.[^/\s]+\/?$/.test(url)) {
    throw new Error(
      `EXPO_PUBLIC_BACKEND_URL must be the server's https:// address (it is "${url}"). Set it in eas.json.`
    );
  }
}

const config = getDefaultConfig(__dirname);
// The address is baked into cached code, so a new address must not reuse old cache entries.
config.cacheVersion = `${config.cacheVersion || ''}|${process.env.EXPO_PUBLIC_BACKEND_URL || ''}`;

// Use a stable on-disk store (shared across web/android)
const root = process.env.METRO_CACHE_ROOT || path.join(__dirname, '.metro-cache');
config.cacheStores = [
  new FileStore({ root: path.join(root, 'cache') }),
];


// // Exclude unnecessary directories from file watching
// config.watchFolders = [__dirname];
// config.resolver.blacklistRE = /(.*)\/(__tests__|android|ios|build|dist|.git|node_modules\/.*\/android|node_modules\/.*\/ios|node_modules\/.*\/windows|node_modules\/.*\/macos)(\/.*)?$/;

// // Alternative: use a more aggressive exclusion pattern
// config.resolver.blacklistRE = /node_modules\/.*\/(android|ios|windows|macos|__tests__|\.git|.*\.android\.js|.*\.ios\.js)$/;

// Reduce the number of workers to decrease resource usage
config.maxWorkers = 2;

module.exports = config;
