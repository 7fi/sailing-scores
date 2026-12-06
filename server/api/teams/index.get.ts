import { listTeams } from '../../db/queries/teams'

export default defineEventHandler(() => listTeams())
