import { t, type MessageKey, type PropertiesDisplay, type PropertyVisibility } from "@nootion/shared";

const VISIBILITY_LABELS: Record<PropertyVisibility, MessageKey> = {
  always: "rowProps.visibility.always",
  hideEmpty: "rowProps.visibility.hideEmpty",
  hide: "rowProps.visibility.hide",
};
/** Name of where a property shows on the page of a row ("Hide when empty"...). */
export const visibilityLabel = (v: PropertyVisibility) => t(VISIBILITY_LABELS[v]);

const DISPLAY_LABELS: Record<PropertiesDisplay, MessageKey> = {
  shown: "rowProps.display.shown",
  collapsed: "rowProps.display.collapsed",
  hidden: "rowProps.display.hidden",
};
/** Name of how the properties of a row's page show ("Folded"...). */
export const displayLabel = (d: PropertiesDisplay) => t(DISPLAY_LABELS[d]);
