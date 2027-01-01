/** One channel the user can read, for an event's chat that isn't listed yet because nobody has written in it. */
export default defineEventHandler(async (event) => (await channelContext(event)).channel)
