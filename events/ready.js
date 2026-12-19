const { ActivityType, Events, PermissionsBitField } = require('discord.js');
const config = require('../config.json');
const { loadCommands } = require('../loaders/commandLoader');
const { getAllChannels, removeChannel } = require('../utils/database');
const { startRadio } = require('../utils/player');

const STAGGER_MS = 4000;
const INITIAL_DELAY_MS = 15000;

const REQUIRED_VOICE_PERMS = [
    PermissionsBitField.Flags.ViewChannel,
    PermissionsBitField.Flags.Connect,
    PermissionsBitField.Flags.Speak,
];

async function restoreChannel(client, guildId, channelId) {
    try {
        const guild = await client.guilds.fetch(guildId);
        const channel = await guild.channels.fetch(channelId);

        if (!channel || !channel.isVoiceBased()) {
            removeChannel(guildId);
            return;
        }

        const botPerms = channel.permissionsFor(client.user);
        if (!botPerms || !botPerms.has(REQUIRED_VOICE_PERMS)) {
            console.warn(
                `Skipping rejoin for channel ${channelId} in guild ${guildId}: missing ViewChannel/Connect/Speak permissions.`
            );
            return;
        }

        // Same join + reconnect + shared-stream logic as /play.
        await startRadio(channel);
    } catch (error) {
        // 10004 Unknown Guild, 10003 Unknown Channel: the saved entry is gone for good.
        if (error.code === 10004 || error.code === 10003) {
            removeChannel(guildId);
        }
        console.error(`Failed to rejoin channel ${channelId} in guild ${guildId}:`, error.message);
    }
}

module.exports = {
    name: Events.ClientReady,
    once: true,
    async execute(client) {
        console.log(`Logged in as ${client.user.tag}!`);

        loadCommands(client);

        const savedChannels = getAllChannels();

        setTimeout(() => {
            savedChannels.forEach(({ guildId, channelId }, i) => {
                setTimeout(() => restoreChannel(client, guildId, channelId), i * STAGGER_MS);
            });
        }, INITIAL_DELAY_MS);

        let index = 0;
        const statusMessages = config.statusMessages;
        const intervalMs = (config.statusInterval || 30) * 1000;

        setInterval(() => {
            if (index >= statusMessages.length) index = 0;
            client.user.setActivity(statusMessages[index], { type: ActivityType.Listening });
            index++;
        }, intervalMs);
    },
};
