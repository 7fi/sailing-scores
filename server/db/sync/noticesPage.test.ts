import { describe, expect, it } from 'vitest'
import { parseNoticesPage } from './noticesPage'

// Cut down from real boards: a plain document, an image with a preview, a notice about one race, and
// a description that is only a link.
const PAGE = `<div class="port"><h3>Notice board</h3>
<div class="notice-item"><h4 class="notice-title"><a href="si.pdf">SI&#039;s</a></h4></div>
<div class="notice-item"><h4 class="notice-title"><a href="courses.jpg">Courses</a></h4><p class="notice-preview"><img src="courses.jpg" alt="[Preview for Courses]" width="1703" height="2203" /></p></div>
<div class="notice-item"><h4 class="notice-title"><a href="redress-hearing.pdf">Redress hearing</a></h4><div class="notice-races"><h5>Races</h5><ul class="notice-races-list"><li><span class="notice-division">Division A:</span> <span class="notice-race-nums">4</span></li><li><span class="notice-division">Division B:</span> <span class="notice-race-nums">5-6</span></li></ul></div><div class="notice-description"><p>Sail #3 is requesting redress.</p><p>Location zoom.</p></div></div>
<div class="notice-item"><h4 class="notice-title"><a href="protests.pdf">Protests</a></h4><div class="notice-description"><p><a href="https://docs.google.com/spreadsheets/d/1/edit?gid=0#gid=0">https://docs.google.com/spreadsheets/d/1/edit?gid=0#gid=0</a></p></div></div>
<div class="notice-item"><h4 class="notice-title"><a href="javascript:alert(1)">Bad link</a></h4></div>
</div>`
const at = (file: string) => `https://scores.collegesailing.org/f26/danmark/notices/${file}`

describe('parseNoticesPage', () => {
  it('reads each document with its full address, races and description', () => {
    expect(parseNoticesPage(PAGE, 'f26/danmark')).toEqual([
      { title: "SI's", url: at('si.pdf'), races: null, description: null },
      { title: 'Courses', url: at('courses.jpg'), races: null, description: null },
      {
        title: 'Redress hearing',
        url: at('redress-hearing.pdf'),
        races: 'Division A: 4, Division B: 5-6',
        description: 'Sail #3 is requesting redress.\nLocation zoom.',
      },
      { title: 'Protests', url: at('protests.pdf'), races: null, description: 'https://docs.google.com/spreadsheets/d/1/edit?gid=0#gid=0' },
    ])
  })

  it('finds nothing on a page without a board', () => {
    expect(parseNoticesPage('<div class="port"><h3>Score summary</h3></div>', 'f26/danmark')).toEqual([])
  })
})
