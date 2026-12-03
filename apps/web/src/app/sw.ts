import { type PrecacheEntry, Serwist, type SerwistGlobalConfig } from "serwist";
import { buildRuntimeCaching } from "./sw-caching";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: WorkerGlobalScope;

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: buildRuntimeCaching(),
});

serwist.addEventListeners();
