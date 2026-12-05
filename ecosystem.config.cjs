// PM2 process for the droplet: `pm2 startOrReload ecosystem.config.cjs`.
// The deploy copies this file next to the standalone server.js.
module.exports = {
  apps: [
    {
      name: "notes-web",
      script: "server.js",
      cwd: __dirname,
      // Next's standalone server reads PORT and HOSTNAME. Localhost only: nginx is the way in.
      env: { NODE_ENV: "production", PORT: 3001, HOSTNAME: "127.0.0.1" },
    },
  ],
};
