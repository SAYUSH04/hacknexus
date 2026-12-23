import { z } from "zod";

/**
 * The server later sends requests to this address, so it must be a named host
 * on the internet: no IP addresses, custom ports, or internal names.
 */
function isPublicHost(raw: string) {
  try {
    const { hostname, port, username } = new URL(raw);
    return !port && !username && /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(hostname) && !/\.(local|localhost|internal|lan|home|arpa)$/i.test(hostname);
  } catch {
    return false;
  }
}

export const pushSubscriptionSchema = z.object({
  endpoint: z
    .url({ protocol: /^https$/ })
    .max(1000)
    .refine(isPublicHost, "That isn't a valid push address."),
  keys: z.object({
    p256dh: z.string().min(20).max(200),
    auth: z.string().min(8).max(100),
  }),
});

export const pushEndpointSchema = z.object({ endpoint: z.string().max(1000) });
