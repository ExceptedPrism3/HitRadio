const fs = require('fs');
const os = require('os');
const path = require('path');
const {
    SlashCommandBuilder,
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    MessageFlags,
    version: discordJsVersion,
} = require('discord.js');
const packageJson = require('../package.json');
const config = require('../config.json');
const { getAllChannels } = require('../utils/database');
const { getActiveStreamCount } = require('../utils/player');

let voiceVersion = packageJson.dependencies['@discordjs/voice'] || 'unknown';
try {
    voiceVersion = JSON.parse(
        fs.readFileSync(path.join(__dirname, '../node_modules/@discordjs/voice/package.json'), 'utf8')
    ).version;
} catch (_) {
    /* keep fallback */
}

const OWNER_ID = String(process.env.BOT_OWNER_ID || config.ownerId || '403667971089760257');
const EMBED_COLOR = 0xfb401b;

function formatUptime(seconds) {
    const total = Math.floor(seconds);
    const days = Math.floor(total / 86400);
    const hours = Math.floor((total % 86400) / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    const parts = [];
    if (days > 0) parts.push(`${days}d`);
    if (hours > 0 || parts.length > 0) parts.push(`${hours}h`);
    if (minutes > 0 || parts.length > 0) parts.push(`${minutes}m`);
    parts.push(`${secs}s`);
    return parts.join(' ');
}

function buildStatsEmbed(client) {
    const guildCount = client.guilds.cache.size;
    let totalUsers = 0;
    let totalChannels = 0;
    for (const guild of client.guilds.cache.values()) {
        totalUsers += guild.memberCount || 0;
        totalChannels += guild.channels.cache.size;
    }

    const activeStreams = getActiveStreamCount();
    const savedChannels = getAllChannels().length;
    const wsPing = Math.round(client.ws.ping);

    const mem = process.memoryUsage();
    const rssMb = (mem.rss / 1024 / 1024).toFixed(1);
    const heapMb = (mem.heapUsed / 1024 / 1024).toFixed(1);
    const totalMemMb = os.totalmem() / 1024 / 1024;
    const rssPercent = ((mem.rss / os.totalmem()) * 100).toFixed(1);
    const load1m = os.loadavg()[0].toFixed(2);

    const embed = new EmbedBuilder()
        .setTitle('📊 HitRadio Telemetry')
        .setDescription('Real-time system telemetry and 24/7 radio streaming metrics.')
        .setColor(EMBED_COLOR)
        .setTimestamp()
        .addFields(
            {
                name: '📻 Radio & Streaming',
                value: [
                    `• **Active Voice Streams:** \`${activeStreams}\``,
                    `• **24/7 Persisted Channels:** \`${savedChannels}\``,
                    '• **Audio Stream Quality:** `128 kbps Stereo MP3`',
                    '• **Audio Pipeline:** `Shared FFmpeg + Opus (DAVE E2EE)`',
                ].join('\n'),
                inline: false,
            },
            {
                name: '🌐 Discord Gateway',
                value: [
                    `• **Total Servers:** \`${guildCount.toLocaleString()}\``,
                    `• **Total Users Reached:** \`${totalUsers.toLocaleString()}\``,
                    `• **Total Channels:** \`${totalChannels.toLocaleString()}\``,
                    `• **WebSocket Latency:** \`${wsPing} ms\``,
                    `• **Bot Uptime:** \`${formatUptime(process.uptime())}\``,
                ].join('\n'),
                inline: true,
            },
            {
                name: '⚙️ Hardware & Process',
                value: [
                    `• **Memory (RSS):** \`${rssMb} MB\` (${rssPercent}%)`,
                    `• **JS Heap Used:** \`${heapMb} MB\``,
                    `• **Host RAM:** \`${Math.round(totalMemMb).toLocaleString()} MB\``,
                    `• **CPU Load (1m):** \`${load1m}\``,
                    `• **Process PID:** \`${process.pid}\``,
                ].join('\n'),
                inline: true,
            },
            {
                name: '🟢 Environment & Runtime',
                value: [
                    `• **Node.js:** \`${process.version}\``,
                    `• **discord.js:** \`v${discordJsVersion}\` • **@discordjs/voice:** \`v${voiceVersion}\``,
                    `• **Host OS:** \`${os.type()} ${os.release()} (${os.arch()})\``,
                ].join('\n'),
                inline: false,
            }
        )
        .setFooter({ text: `HitRadio Bot v${packageJson.version} • Owner ID: ${OWNER_ID}` });

    if (client.user) {
        embed.setThumbnail(client.user.displayAvatarURL());
    }

    return embed;
}

function buildStatsComponents() {
    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId('refresh_stats')
            .setLabel('Refresh Stats')
            .setStyle(ButtonStyle.Primary)
            .setEmoji('🔄'),
        new ButtonBuilder()
            .setLabel('Invite Bot')
            .setStyle(ButtonStyle.Link)
            .setEmoji('➕')
            .setURL(
                'https://discord.com/api/oauth2/authorize?client_id=967845086471815248&permissions=277062450240&scope=bot%20applications.commands'
            ),
        new ButtonBuilder()
            .setLabel('Support Server')
            .setStyle(ButtonStyle.Link)
            .setEmoji('💬')
            .setURL('https://discord.com/invite/MfR5mcpVfX')
    );
    return [row];
}

module.exports = {
    OWNER_ID,
    buildStatsEmbed,
    buildStatsComponents,
    data: new SlashCommandBuilder()
        .setName('stats')
        .setDescription('📊 View real-time bot telemetry (Owner only).'),
    async execute(interaction) {
        if (interaction.user.id !== OWNER_ID) {
            const denied = new EmbedBuilder()
                .setColor(0xff0000)
                .setDescription('⛔ You do not have permission to view bot telemetry statistics.');
            await interaction.reply({ embeds: [denied], flags: MessageFlags.Ephemeral });
            return;
        }

        await interaction.reply({
            embeds: [buildStatsEmbed(interaction.client)],
            components: buildStatsComponents(),
            flags: MessageFlags.Ephemeral,
        });
    },
};
