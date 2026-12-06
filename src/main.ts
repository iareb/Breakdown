import { mount } from 'svelte'
import './app.css'
// Spike follow-file: the spike's screen replaces the app on this branch
import Spike from './Spike.svelte'

const app = mount(Spike, {
  target: document.getElementById('app')!,
})

export default app
