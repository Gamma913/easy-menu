import { Channel, Client, Realtime } from "appwrite";
import { menuDatabase } from "../backend/appwrite-menu.mjs";

export async function watchLiveMenu(refresh) {
  const { endpoint, projectId } = EASY_MENU_PREVIEW_CONFIG.appwrite;
  const client = new Client().setEndpoint(endpoint).setProject(projectId);
  const realtime = new Realtime(client);
  const updates = Channel.tablesdb(menuDatabase).table("menu-updates").row("current");
  // Read once the socket opens to catch saves made while connecting or reconnecting.
  realtime.onOpen(refresh);
  await realtime.subscribe(updates, refresh);
}
