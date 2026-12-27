import './load-env'

import { createApp } from './app'
import { env } from './config/env'

export { createApp }

const app = createApp().listen(env.PORT)

console.log(`Avnac backend running at ${app.server?.hostname}:${app.server?.port}`)
