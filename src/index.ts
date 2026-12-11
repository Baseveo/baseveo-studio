/**
 * The @baseveo/studio package: the project screens of Studio, for a host to mount (decision
 * 0032). The self-hosted image is one host (src/app); the cloud console is the other. Import
 * "@baseveo/studio/styles.css" once next to the component.
 * @module
 */
export { Studio, type StudioProps } from './studio/Studio';
export type { HostLink } from './studio/Sidebar';
export { sameOriginTransport, type Transport } from './api/transport';
export { absolutePath, relativePath, type StudioLocation } from './routing/location';
