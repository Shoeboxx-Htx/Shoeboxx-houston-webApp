"use client";

import { createContext, useContext } from "react";
import { DEFAULT_SHOP, type ShopSettings } from "@/lib/shop";
import { shopTime, type ShopTimeStyle } from "@/lib/shop-time";

const ShopContext = createContext<ShopSettings>(DEFAULT_SHOP);

/** Parts of the store that are only offered when they'd work (server-computed). */
export interface StoreFeatures {
  drops: boolean;
  deals: boolean;
  shipping: boolean;
}

const FeaturesContext = createContext<StoreFeatures>({ drops: false, deals: false, shipping: false });

export function useStoreFeatures(): StoreFeatures {
  return useContext(FeaturesContext);
}

/** Makes the shop's settings available to client components (root layout). */
export function ShopProvider({
  value,
  features,
  children,
}: {
  value: ShopSettings;
  features: StoreFeatures;
  children: React.ReactNode;
}) {
  return (
    <ShopContext.Provider value={value}>
      <FeaturesContext.Provider value={features}>{children}</FeaturesContext.Provider>
    </ShopContext.Provider>
  );
}

/** The shop's name, address, hours, pickup promise, etc. */
export function useShop(): ShopSettings {
  return useContext(ShopContext);
}

/** Format a moment in the shop's time zone (same on the server and the phone). */
export function useShopTime(): (at: string | Date | null | undefined, style?: ShopTimeStyle) => string {
  const { timezone } = useShop();
  return (at, style) => shopTime(at, timezone, style);
}
