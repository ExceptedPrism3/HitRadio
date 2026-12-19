const {
    getVoiceConnection,
    joinVoiceChannel,
    createAudioPlayer,
    createAudioResource,
    AudioPlayerStatus,
    NoSubscriberBehavior,
    VoiceConnectionStatus,
    VoiceConnectionDisconnectReason,
    entersState,
    StreamType,
} = require('@discordjs/voice');
const prism = require('prism-media');
const {
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    MessageFlags,
} = require('discord.js');
const { saveChannel, removeChannel } = require('../utils/database');
const config = require('../config.json');

const mp3_link = config.radioUrl;

const READY_TIMEOUT_MS = 60e3;
const MAX_REJOIN_ATTEMPTS = 15;
const REJOIN_BASE_DELAY_MS = 2000;
const REJOIN_MAX_DELAY_MS = 30e3;
const KICK_CONFIRM_MS = 5000;
const STREAM_RETRY_MS = 3000;

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

let cachedLibopusSupport = null;
function supportsLibopus() {
    if (cachedLibopusSupport === null) {
        try {
            cachedLibopusSupport = prism.FFmpeg.getInfo().output.includes('--enable-libopus');
        } catch (_) {
            cachedLibopusSupport = false;
        }
    }
    return cachedLibopusSupport;
}

function waitForReady(connection, timeoutMs = READY_TIMEOUT_MS) {
    return new Promise((resolve, reject) => {
        if (connection.state.status === VoiceConnectionStatus.Ready) {
            resolve();
            return;
        }
        const timeout = setTimeout(() => {
            connection.removeListener(VoiceConnectionStatus.Ready, onReady);
            connection.removeListener(VoiceConnectionStatus.Destroyed, onDestroyed);
            reject(new Error('Voice connection timed out'));
        }, timeoutMs);
        const onReady = () => {
            clearTimeout(timeout);
            connection.removeListener(VoiceConnectionStatus.Destroyed, onDestroyed);
            resolve();
        };
        const onDestroyed = () => {
            clearTimeout(timeout);
            connection.removeListener(VoiceConnectionStatus.Ready, onReady);
            reject(new Error('Connection destroyed before ready'));
        };
        connection.once(VoiceConnectionStatus.Ready, onReady);
        connection.once(VoiceConnectionStatus.Destroyed, onDestroyed);
    });
}

function createHitRadioResource() {
    const useOpus = supportsLibopus();
    const args = [
        '-reconnect',
        '1',
        '-reconnect_streamed',
        '1',
        '-reconnect_at_eof',
        '1',
        '-reconnect_delay_max',
        '5',
        '-analyzeduration',
        '0',
        '-probesize',
        '32768',
        '-loglevel',
        'error',
        '-user_agent',
        'HitRadioDiscordBot/4.2',
        '-i',
        mp3_link,
        '-vn',
    ];

    if (useOpus) {
        args.push('-c:a', 'libopus', '-b:a', '128k', '-ar', '48000', '-ac', '2', '-f', 'ogg');
    } else {
        args.push('-f', 's16le', '-ar', '48000', '-ac', '2');
    }

    const ffmpeg = new prism.FFmpeg({ args });
    return createAudioResource(ffmpeg, {
        inputType: useOpus ? StreamType.OggOpus : StreamType.Raw,
        inlineVolume: false,
    });
}

// Single shared AudioPlayer across all guilds: 1 FFmpeg process & 1 HTTP stream total.
const activeConnections = new Set();
let sharedPlayer = null;
let streamRetryTimer = null;

function clearStreamRetry() {
    if (streamRetryTimer) {
        clearTimeout(streamRetryTimer);
        streamRetryTimer = null;
    }
}

function getSharedPlayer() {
    if (sharedPlayer) return sharedPlayer;

    sharedPlayer = createAudioPlayer({
        behaviors: { noSubscriber: NoSubscriberBehavior.Stop },
    });

    // A stream error is always followed by Idle, so restarting on Idle covers both cases.
    sharedPlayer.on(AudioPlayerStatus.Idle, () => {
        if (activeConnections.size === 0) return;
        if (streamRetryTimer) return;

        streamRetryTimer = setTimeout(() => {
            streamRetryTimer = null;
            if (activeConnections.size === 0) return;
            if (sharedPlayer.state.status !== AudioPlayerStatus.Idle) return;

            try {
                console.log('Restarting shared HitRadio stream...');
                sharedPlayer.play(createHitRadioResource());
            } catch (error) {
                console.error('Failed to restart shared stream:', error.message);
            }
        }, STREAM_RETRY_MS);
    });

    sharedPlayer.on('error', error => {
        console.error('Shared AudioPlayer Error:', error.message);
    });

    return sharedPlayer;
}

function subscribeToSharedPlayer(connection) {
    const player = getSharedPlayer();
    activeConnections.add(connection);
    connection.subscribe(player);

    clearStreamRetry();
    if (player.state.status === AudioPlayerStatus.Idle) {
        player.play(createHitRadioResource());
    }

    const onDestroyed = () => {
        activeConnections.delete(connection);
        if (activeConnections.size === 0) {
            clearStreamRetry();
            player.stop(true);
            console.log('No active voice channels left; stopped shared radio stream.');
        }
    };
    connection.once(VoiceConnectionStatus.Destroyed, onDestroyed);
}

function getActiveStreamCount() {
    return activeConnections.size;
}

function safeDestroy(connection) {
    if (connection.state.status === VoiceConnectionStatus.Destroyed) return;
    try {
        connection.destroy();
    } catch (_) {
        /* noop */
    }
}

/**
 * Handle a Disconnected voice connection.
 *
 * - Close code 4014 means we were moved, kicked, or the channel was deleted. If Discord
 *   reconnects us within a few seconds, we were moved. If the gateway then shows the bot
 *   in no voice channel, we were kicked (or the channel is gone): leave and forget the channel.
 * - Anything else: rejoin with a growing delay, using the library's own
 *   `connection.rejoinAttempts` counter (reset automatically on Ready).
 */
async function handleDisconnect(connection, guild, state) {
    const guildId = connection.joinConfig.guildId;

    if (
        state.reason === VoiceConnectionDisconnectReason.WebSocketClose &&
        state.closeCode === 4014
    ) {
        try {
            await entersState(connection, VoiceConnectionStatus.Connecting, KICK_CONFIRM_MS);
            return; // Moved to another channel; Discord is reconnecting us.
        } catch (_) {
            /* not reconnecting by itself */
        }

        if (connection.state.status !== VoiceConnectionStatus.Disconnected) return;

        const botChannelId = guild.members.me?.voice?.channelId ?? null;
        if (botChannelId === null) {
            console.log(`Removed from voice in guild ${guildId} (kicked or channel deleted).`);
            safeDestroy(connection);
            removeChannel(guildId);
            return;
        }
        // Gateway still shows us in a channel, so this was a connection problem, not a kick.
    }

    if (connection.rejoinAttempts >= MAX_REJOIN_ATTEMPTS) {
        console.warn(
            `Giving up on voice in guild ${guildId} after ${connection.rejoinAttempts} rejoin attempts.`
        );
        // Keep the DB entry so the bot tries again after the next restart.
        safeDestroy(connection);
        return;
    }

    const delay = Math.min(
        (connection.rejoinAttempts + 1) * REJOIN_BASE_DELAY_MS,
        REJOIN_MAX_DELAY_MS
    );
    console.log(
        `Voice disconnected in guild ${guildId}, rejoining in ${delay}ms (attempt ${connection.rejoinAttempts + 1}/${MAX_REJOIN_ATTEMPTS}).`
    );
    await wait(delay);

    if (connection.state.status === VoiceConnectionStatus.Disconnected) {
        connection.rejoin();
    }
}

function attachConnectionHandlers(connection, guild) {
    if (connection.hitRadioHandlersAttached) return;
    connection.hitRadioHandlersAttached = true;

    const guildId = connection.joinConfig.guildId;
    let recovering = false;

    connection.on('stateChange', async (oldState, newState) => {
        if (oldState.status === newState.status) return;
        console.log(`[${guildId}] Connection state: ${oldState.status} -> ${newState.status}`);

        if (newState.status === VoiceConnectionStatus.Ready) {
            // Save only once we are actually connected. Also follows the bot if it is moved.
            saveChannel(guildId, connection.joinConfig.channelId);
        } else if (newState.status === VoiceConnectionStatus.Disconnected) {
            if (recovering) return;
            recovering = true;
            try {
                await handleDisconnect(connection, guild, newState);
            } catch (error) {
                console.error(`[${guildId}] Error while handling disconnect:`, error.message);
            } finally {
                recovering = false;
            }
        }
    });

    connection.on('error', error => {
        console.error(`[${guildId}] VoiceConnection Error:`, error.message);
    });
}

/**
 * Join a voice channel and subscribe it to the shared radio stream.
 * Used by /play and by the startup restore. Throws if the connection cannot become ready.
 * On success the channel is saved to the DB (via the Ready handler).
 */
async function startRadio(channel) {
    const guildId = channel.guild.id;
    console.log(`Joining voice channel ${channel.id} in guild ${guildId}`);

    const connection = joinVoiceChannel({
        channelId: channel.id,
        guildId,
        adapterCreator: channel.guild.voiceAdapterCreator,
    });
    attachConnectionHandlers(connection, channel.guild);

    try {
        await waitForReady(connection, READY_TIMEOUT_MS);
    } catch (error) {
        safeDestroy(connection);
        throw error;
    }

    subscribeToSharedPlayer(connection);
    console.log(
        `Started playing in guild ${guildId}, channel ${channel.id} (active streams: ${activeConnections.size})`
    );

    return connection;
}

/**
 * Discord voice can drop (522/521, gateway moves) while @discordjs/voice still
 * holds a VoiceConnection. Then /play says "already playing" with no bot in VC.
 * If the gateway says we are not in a channel (or we're in a different one),
 * destroy the stale connection so commands work again.
 */
function pruneStaleVoiceConnection(guild) {
    const connection = getVoiceConnection(guild.id);
    if (!connection || connection.state.status === VoiceConnectionStatus.Destroyed) {
        return;
    }

    const botVoiceChannelId = guild.members.me?.voice?.channelId ?? null;

    if (botVoiceChannelId === null || connection.joinConfig.channelId !== botVoiceChannelId) {
        safeDestroy(connection);
    }
}

class Player {
    constructor(interaction) {
        this.interaction = interaction;
        pruneStaleVoiceConnection(interaction.guild);
        this.connection = getVoiceConnection(interaction.guild.id);
    }

    sendEmbed(color, description, emoji = '') {
        const embed = new EmbedBuilder().setColor(color).setDescription(`${emoji} ${description}`);

        const components = [];

        if (color === '#00FF00' && description.includes('Now playing')) {
            const stopButton = new ButtonBuilder()
                .setCustomId('stop_radio')
                .setLabel('Stop Radio')
                .setStyle(ButtonStyle.Danger)
                .setEmoji('🛑');

            const row = new ActionRowBuilder().addComponents(stopButton);
            components.push(row);
        }

        const payload = { embeds: [embed], components };
        if (this.interaction.deferred) {
            return this.interaction.editReply(payload);
        }
        return this.interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
    }

    async checkUserInVoiceChannel() {
        const userChannel = this.interaction.member.voice.channel;
        if (!userChannel) {
            await this.sendEmbed('#FF0000', 'You need to join a voice channel first!', '❌');
            return null;
        }
        return userChannel;
    }

    async checkBotInVoiceChannel(userChannel) {
        if (!this.connection) return false;

        if (this.connection.joinConfig.channelId === userChannel.id) {
            await this.sendEmbed('#FFFF00', 'I am already playing music in this voice channel!', '⚠️');
        } else {
            await this.sendEmbed('#FF0000', 'I am already playing music in another voice channel!', '❌');
        }
        return true;
    }

    async playMusic() {
        const userChannel = await this.checkUserInVoiceChannel();
        if (!userChannel) return;

        if (await this.checkBotInVoiceChannel(userChannel)) return;

        await this.interaction.deferReply({ flags: MessageFlags.Ephemeral });

        try {
            this.connection = await startRadio(userChannel);
            await this.sendEmbed('#00FF00', 'Now playing the Hits 24/7!', '🎶');
        } catch (error) {
            console.error('Failed to play audio:', error.message);
            await this.sendEmbed('#FF0000', `Failed to connect to voice channel: ${error.message}`, '❌');
        }
    }

    async leaveChannel() {
        const userChannel = await this.checkUserInVoiceChannel();
        if (!userChannel) return;

        if (!this.connection) {
            await this.sendEmbed('#FF0000', 'I am not in any voice channel!', '❌');
            return;
        }

        if (this.connection.joinConfig.channelId !== userChannel.id) {
            await this.sendEmbed(
                '#FF0000',
                'You need to be in the same voice channel as me to use this command!',
                '❌'
            );
            return;
        }

        safeDestroy(this.connection);
        removeChannel(userChannel.guild.id);
        await this.sendEmbed('#00FF00', 'Left the voice channel!', '👋');
    }
}

module.exports = {
    Player,
    mp3_link,
    createHitRadioResource,
    waitForReady,
    startRadio,
    getActiveStreamCount,
};
