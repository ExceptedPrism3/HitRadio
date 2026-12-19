const { SlashCommandBuilder, MessageFlags } = require('discord.js');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('ping')
        .setDescription("🏓 Check the bot's latency."),
    async execute(interaction) {
        const wsPing = Math.round(interaction.client.ws.ping);
        const start = Date.now();
        await interaction.reply({
            embeds: [
                {
                    color: 65280,
                    description: `🏓 Pong! WebSocket latency: **${wsPing}ms**.`,
                },
            ],
            flags: MessageFlags.Ephemeral,
        });
        const roundtrip = Date.now() - start;
        await interaction.editReply({
            embeds: [
                {
                    color: 65280,
                    description: `🏓 Pong! WebSocket: **${wsPing}ms** • Roundtrip: **${roundtrip}ms**.`,
                },
            ],
        });
    },
};
