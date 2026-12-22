// The bundled app has a local URL. Links sent to other people must always use the website.
declare const __HH_BUNDLED_IOS__: boolean;
export const bundledIOS = typeof __HH_BUNDLED_IOS__ !== 'undefined' && __HH_BUNDLED_IOS__;
export const familyWebsite = () => bundledIOS ? 'https://app.hhfamily.ca/' : location.origin + location.pathname;
