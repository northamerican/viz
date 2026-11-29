import { AccountsDb } from "./server/db/AccountsDb";
import { QueuesDb } from "./server/db/QueuesDb";
import { SettingsDb } from "./server/db/SettingsDb";
import { appUrl } from "./server/consts";

export async function onGetAppUrl() {
  return appUrl;
}

export async function onGetSettings() {
  return SettingsDb.settings;
}

export async function onGetQueuesWithVideos() {
  return QueuesDb.queuesWithVideos;
}

export async function onGetAccountsAsArray() {
  return AccountsDb.accountsAsArray;
}
