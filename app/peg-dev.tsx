// peg の編集画面だけを開く開発用の入口 (peg.html)。build には含めない
import { render } from 'preact'
import PegEditor from './components/peg/PegEditor'
import './style.css'

render(<PegEditor />, document.getElementById('app')!)
