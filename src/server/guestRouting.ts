const loopbackAddresses = ["127.0.0.1", "::1", "::ffff:127.0.0.1"];

/** The request comes from the machine running the server (the host). */
export const isLoopbackAddress = (address: string | undefined) =>
  loopbackAddresses.includes(address);

const appPaths = ["/", "/index.html"];

/**
 * Guests (anyone not on the host machine) who open the app get the guest
 * page instead. Returns the path to serve, or null to leave the request alone.
 */
export const guestRewrite = (
  path: string,
  remoteAddress: string | undefined
) =>
  appPaths.includes(path) && !isLoopbackAddress(remoteAddress)
    ? "/guest.html"
    : null;
