# 🎵 HitRadio

![Banner](previews/HitRadio.gif)

![Node.js](https://img.shields.io/badge/Node.js-v20+-green?style=for-the-badge&logo=node.js)
![Discord.js](https://img.shields.io/badge/Discord.js-v14-blue?style=for-the-badge&logo=discord)
![License](https://img.shields.io/badge/License-AGPL_v3-red?style=for-the-badge)
![Status](https://img.shields.io/badge/Status-Active-success?style=for-the-badge)
![Code Style](https://img.shields.io/badge/Code_Style-Prettier-ff69b4?style=for-the-badge&logo=prettier)

HitRadio is a 24/7 Discord radio bot that streams non-stop hits from **HitRadio Maroc** into voice channels. Built with Node.js, `discord.js` v14, and `@discordjs/voice` (with DAVE E2EE support).

> Looking for the older Python version? It is archived on the `python-legacy` branch.

## 🚀 Features

- **24/7 Streaming**: Continuous live audio from HitRadio Maroc.
- **Shared Audio Pipeline**: Uses a single shared `AudioPlayer` and one FFmpeg (`libopus`) process across all servers to keep CPU, RAM, and bandwidth low.
- **Resilient Auto-Reconnect**: FFmpeg inline HTTP reconnect flags, exponential backoff on voice drops, proper kick/move detection, and automatic channel restore on restart (via SQLite).
- **Easy Control**: Interactive **Stop Radio** 🛑 button and slash commands.
- **Owner Telemetry**: Private `/stats` dashboard with live refresh button, restricted to the bot owner.
- **Custom Status**: Rotates through artists and shows automatically.
- **Daily Log Rotation**: Writes dated logs under `logs/` and automatically prunes files older than 14 days.

## 🛠️ Installation

### Prerequisites

- **Node.js v20.19+** (v22+ recommended)
- **npm**
- **FFmpeg** (with `libopus` support recommended)

### Linux (Ubuntu/Debian) Requirements
```bash
sudo apt-get update
sudo apt-get install -y build-essential python3 ffmpeg
```

### Steps

1. **Clone the repository:**
   ```bash
   git clone https://github.com/ExceptedPrism3/HitRadio.git
   cd HitRadio
   ```

2. **Install dependencies:**
   ```bash
   npm ci --omit=dev
   ```

3. **Create a `.env` file:**
   ```env
   DISCORD_TOKEN=your_bot_token
   # Optional: overrides ownerId in config.json for /stats
   BOT_OWNER_ID=your_discord_user_id
   ```

4. **Configure the bot (Optional):**
   Edit `config.json` to customize status messages, status interval, radio stream URL, or `ownerId`.

5. **Run the bot:**
   ```bash
   # Development
   node hitradio.js

   # Production (recommended)
   pm2 start hitradio.js --name hitradio
   ```

## 🎮 Commands

- **/play** - 🎶 Start playing the radio in your voice channel.
- **/stop** - 🛑 Stop the radio and leave the channel.
- **/ping** - 🏓 Check WebSocket and roundtrip latency.
- **/uptime** - ⏱️ Check how long the bot has been running.
- **/info** - ℹ️ Get information about the bot.
- **/vote** - 🗳️ Get voting and invite links.
- **/help** - ❓ List all available commands.
- **/stats** - 📊 View real-time bot telemetry *(Owner only)*.

## 🤝 Contribution

We welcome contributions! Feel free to fork this project, submit issues, or create pull requests.

1. Fork the repository.
2. Create a new branch (`git checkout -b feature-branch`).
3. Run `npm run lint` to verify code style.
4. Commit and push your changes.
5. Open a Pull Request.

## 📜 License

This project is licensed under the **GNU AGPL v3** License - see the **[LICENSE](LICENSE)** file for details.

## 🛠️ Support

If you encounter any issues or have questions, feel free to join our **[Support Discord Server](https://discord.gg/MfR5mcpVfX)** or open an issue on GitHub.

---

Made with ❤️ by **Prism3**
