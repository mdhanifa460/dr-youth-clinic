"use client";

import { createContext, useContext } from "react";
import { type BranchContacts, type SiteConfig, SITE_CONFIG_DEFAULTS } from "@/app/lib/siteConfigTypes";

const SiteConfigContext = createContext<SiteConfig>(SITE_CONFIG_DEFAULTS);

const NO_CONTACTS: BranchContacts = {};
const BranchContactsContext = createContext<BranchContacts>(NO_CONTACTS);

export function SiteConfigProvider({
  initial,
  branchContacts = NO_CONTACTS,
  children,
}: {
  initial: SiteConfig;
  branchContacts?: BranchContacts;
  children: React.ReactNode;
}) {
  return (
    <SiteConfigContext.Provider value={initial}>
      <BranchContactsContext.Provider value={branchContacts}>{children}</BranchContactsContext.Provider>
    </SiteConfigContext.Provider>
  );
}

export function useBranchContacts(): BranchContacts {
  return useContext(BranchContactsContext);
}

export function useSiteConfig(): SiteConfig {
  return useContext(SiteConfigContext);
}
