require('./utils/logger');
require('dotenv').config();

// CRITICAL: Initialize sodium-native BEFORE requiring @discordjs/voice
try {
    require('sodium-native');
    console.log('Loaded sodium-native for voice encryption');
} catch (err) {
    console.warn('sodium-native not loaded (falling back to Node native crypto):', err.message);
}

// Now we can safely require @discordjs/voice
const {
    Client,
    GatewayIntentBits,
    Collection,
    PermissionsBitField,
    MessageFlags,
} = require('discord.js');
const { loadEvents } = require('./loaders/eventLoader');
const { generateDependencyReport } = require('@discordjs/voice');
const { Player } = require('./utils/player');
const { OWNER_ID, buildStatsEmbed, buildStatsComponents } = require('./commands/stats');

// Log dependency report for debugging
console.log('Voice dependency report:');
console.log(generateDependencyReport());

const client = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
});

client.commands = new Collection();

loadEvents(client);

async function replyWithError(interaction) {
    const payload = {
        content: 'There was an error executing that command!',
        flags: MessageFlags.Ephemeral,
    };
    try {
        if (interaction.deferred || interaction.replied) {
            await interaction.followUp(payload);
        } else {
            await interaction.reply(payload);
        }
    } catch (err) {
        console.error('Failed to send error reply:', err.message);
    }
}

client.on('interactionCreate', async interaction => {
    if (interaction.isButton()) {
        if (interaction.customId === 'stop_radio') {
            try {
                const player = new Player(interaction);
                await player.leaveChannel();
            } catch (error) {
                console.error(error);
                await replyWithError(interaction);
            }
            return;
        }

        if (interaction.customId === 'refresh_stats') {
            try {
                if (interaction.user.id !== OWNER_ID) {
                    await interaction.reply({
                        content: '⛔ You are not authorized to refresh bot telemetry.',
                        flags: MessageFlags.Ephemeral,
                    });
                    return;
                }
                await interaction.update({
                    embeds: [buildStatsEmbed(interaction.client)],
                    components: buildStatsComponents(),
                });
            } catch (error) {
                console.error(error);
                await replyWithError(interaction);
            }
            return;
        }
    }

    if (!interaction.isChatInputCommand()) return;

    const command = client.commands.get(interaction.commandName);
    if (!command) return;

    // Only /play requires Connect & Speak permissions in the user's voice channel.
    if (
        interaction.commandName === 'play' &&
        interaction.guild &&
        interaction.member.voice.channel
    ) {
        const requiredPermissions = [
            PermissionsBitField.Flags.ViewChannel,
            PermissionsBitField.Flags.Connect,
            PermissionsBitField.Flags.Speak,
        ];
        const botPermissions = interaction.member.voice.channel.permissionsFor(client.user);
        if (!botPermissions || !botPermissions.has(requiredPermissions)) {
            return interaction.reply({
                content:
                    'I do not have the required permissions (View Channel, Connect, Speak) in this voice channel!',
                flags: MessageFlags.Ephemeral,
            });
        }
    }

    try {
        await command.execute(interaction);
    } catch (error) {
        console.error(error);
        await replyWithError(interaction);
    }
});

client.on('error', error => {
    console.error('Discord client error:', error);
});

process.on('unhandledRejection', reason => {
    console.error('Unhandled promise rejection:', reason instanceof Error ? reason.stack : reason);
});

// Start the bot
client.login(process.env.DISCORD_TOKEN);
