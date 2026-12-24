// The limits set for running Pulse, in US dollars a month: the AI that reads commits for the lessons, and the server.
// They are limits, not what was spent, and the time of the people who run it is not counted. One place, because the
// support page and the end of the digest both say them.
// The AI limit is 80 EUR a month from January 2027, 88 USD at the rate the lessons pipeline counts with.
export const COSTS = { api: 90, server: 25 }
export const COST_TOTAL = COSTS.api + COSTS.server
