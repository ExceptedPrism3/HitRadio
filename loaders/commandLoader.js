const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { REST, Routes } = require('discord.js');

const dataDir = path.resolve(__dirname, '../data');

async function loadCommands(client) {
    const commands = [];
    const commandsPath = path.join(__dirname, '../commands');
    const commandFiles = fs
        .readdirSync(commandsPath)
        .filter(file => file.endsWith('.js'))
        .sort();

    for (const file of commandFiles) {
        const command = require(path.join(commandsPath, file));
        client.commands.set(command.data.name, command);
        commands.push(command.data.toJSON());
    }

    if (commands.length > 0) {
        await registerCommandsIfChanged(client, commands);
    }
}

async function registerCommandsIfChanged(client, commands) {
    const clientId = client.user.id;
    const payloadHash = crypto
        .createHash('sha256')
        .update(JSON.stringify(commands))
        .digest('hex');

    const hashFile = path.join(dataDir, `.commands-hash-${clientId}`);
    const forceDeploy = process.env.FORCE_DEPLOY_COMMANDS === '1';

    if (!forceDeploy && fs.existsSync(hashFile)) {
        const savedHash = fs.readFileSync(hashFile, 'utf8').trim();
        if (savedHash === payloadHash) {
            console.log(`Slash commands unchanged (${commands.length} commands); skipping REST PUT.`);
            return;
        }
    }

    const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);

    try {
        await rest.put(Routes.applicationCommands(clientId), { body: commands });
        if (!fs.existsSync(dataDir)) {
            fs.mkdirSync(dataDir, { recursive: true });
        }
        fs.writeFileSync(hashFile, `${payloadHash}\n`, 'utf8');
        console.log(`Registered ${commands.length} global slash commands.`);
    } catch (error) {
        console.error('Failed to reload application (/) commands:', error);
    }
}

module.exports = { loadCommands };
