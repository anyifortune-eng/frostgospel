/** The connector lives on the real site, whichever address the visitor is on. */
export const CONNECTOR_ADDRESS = "https://frostgospel.com/mcp";

/** Claude's official install link: opens its "Add custom connector" window with the name and address filled in. */
export const ADD_TO_CLAUDE_URL = `https://claude.ai/customize/connectors?${new URLSearchParams({
  modal: "add-custom-connector",
  connectorName: "FrostGospel",
  connectorUrl: CONNECTOR_ADDRESS,
})}`;
