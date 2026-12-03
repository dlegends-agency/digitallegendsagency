// OpenUI would otherwise load its inspector from a public CDN while developing. We do not want outside
// scripts running inside the signed-in admin, so it is replaced with nothing.
export const OpenUIDevtools = () => null
