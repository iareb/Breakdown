import { mount } from 'svelte'
import './app.css'
import App from './Spike.svelte' // spike touch-editing: the test page instead of the app

const app = mount(App, {
  target: document.getElementById('app')!,
})

export default app
