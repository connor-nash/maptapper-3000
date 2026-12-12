import "dotenv/config";
import { ActivityType, Client, Events, GatewayIntentBits } from "discord.js";
import { buildSlashCommands, handleInteraction } from "./commands/index.js";
import * as db from "./database.js";
import { handleMemberUpdate, handleMessage } from "./handlers/listener.js";
import { Scheduler } from "./handlers/scheduler.js";
import * as teams from "./teams.js";
import { getWebAccessKey, getWebBaseUrl } from "./web/links.js";
import { startWebServer } from "./web/server.js";

function seedLegacyScores(): void {
  if (db.hasLegacyScores()) return;
  const legacy: [string, string, number][] = [
    ["seed:pitystomper69", "pitystomper69", 990],
    ["seed:chicken__man.", "chicken__man.", 984],
    ["seed:Zach Coury", "Zach Coury", 969],
  ];
  for (const [discordId, username, finalScore] of legacy) {
    db.seedScore(discordId, username, finalScore);
  }
  console.log("Seeded 3 legacy scores.");
}

async function main(): Promise<void> {
  const token = process.env.DISCORD_TOKEN;
  if (!token) {
    throw new Error("DISCORD_TOKEN environment variable is required.");
  }

  db.initDb();
  seedLegacyScores();
  db.runFourBangerBackfill();
  getWebAccessKey();

  const port = Number(process.env.PORT ?? 3000);
  await startWebServer(port);
  console.log(`Companion web server listening on port ${port} (${getWebBaseUrl()})`);

  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
      GatewayIntentBits.GuildMembers,
    ],
  });

  let teamCommandsSynced = teams.isTeamBattleActive();

  const syncCommands = async (force = false): Promise<void> => {
    if (!client.application) return;
    if (!force && teamCommandsSynced) return;
    const active = teams.isTeamBattleActive();
    await client.application.commands.set(buildSlashCommands(active));
    teamCommandsSynced = active;
    console.log("Synced slash commands.");
  };

  const scheduler = new Scheduler(client, () => syncCommands(false));

  client.once(Events.ClientReady, async (readyClient) => {
    console.log(`MapTapper 3000 online as ${readyClient.user.tag} (${readyClient.user.id})`);
    readyClient.user.setPresence({
      activities: [{ name: "maptap.gg scores", type: ActivityType.Watching }],
    });
    await syncCommands(true);
    await scheduler.startupCatchup();
    scheduler.start();
  });

  client.on(Events.MessageCreate, async (message) => {
    try {
      await handleMessage(message);
    } catch (err) {
      console.error("Message handler failed:", err);
    }
  });

  client.on(Events.GuildMemberUpdate, async (oldMember, newMember) => {
    try {
      await handleMemberUpdate(oldMember, newMember, client);
    } catch (err) {
      console.error("Member update handler failed:", err);
    }
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    if (!interaction.isChatInputCommand()) return;
    try {
      await handleInteraction(interaction);
    } catch (err) {
      console.error("Interaction handler failed:", err);
      const reply = { content: "Something went wrong running that command." };
      if (interaction.deferred || interaction.replied) {
        await interaction.editReply(reply).catch(() => undefined);
      } else {
        await interaction.reply(reply).catch(() => undefined);
      }
    }
  });

  await client.login(token);
}

main().catch((err) => {
  console.error("Fatal startup error:", err);
  process.exit(1);
});
