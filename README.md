# fluid-ui-sandbox

思考と操作を途切れさせないUIを、触って比べるための試作です。Webページエディタのような制作ツールを想定しています。

- **[エディタ試作を開く](https://hashrock-sandbox.github.io/fluid-ui-sandbox/)**
- **[実験ノートを開く](https://hashrock-sandbox.github.io/fluid-ui-sandbox/notes.html)**

[![エディタ試作の画面](docs/editor.png)](https://hashrock-sandbox.github.io/fluid-ui-sandbox/)

## エディタ試作

パネル、タブ、ポップアップ、ハーフモーダル、details、ドロップダウン、並べ替え、パン・ズームなどを1つの画面に入れています。

上のバーで「なし／やりすぎ／滑らか」を切り替え、下の帯の「試す」で動かします。速度を1/5にすると違いが見やすくなります。

## 実験ノート

従来の方式と改善案に同じ入力を流し、差を測ります。

| 実験 | 従来 | 改善案 |
|---|---|---|
| 動作中に5回、向きを変える | 4回無視される | すべて効く |
| 拡大する | 見ていた点が画面外へ出る | 動かない |
| 0.1秒遅れるドラッグ | 平均29px、最大34pxずれる | 予測で平均7px、最大60px |
| 別のページを見て戻る | 位置も選択も消える | 両方残る |
| 境目で手が揺れる | 11回切り替わる | 1回 |
| スライダーを元に戻す | 24回押す | 1回 |
| 10回繰り返す操作 | 450msの動きで計4.7秒動く | 即時なら0秒 |
| 桁数や保存表示が変わる | 周りが8回動く | 0回 |

数値は、決めた入力を幅1280pxのChromeで流した結果です。人の集中や速さへの効果を示すものではありません。

## いまの考え

動かすのは、動きがないと何が起きたか見失うときだけ。頻繁に使う操作ほど、即時に近づけます。

| | 見失いやすい | 見失わない |
|---|---|---|
| たまに使う | しっかり繋ぐ（0.2〜0.35秒） | 即時か、ごく軽いフェード |
| 頻繁に使う | 短く繋ぐ、または動かさずに済む配置にする | 即時 |

秒数と分け方は仮説です。

## 手元で動かす

依存もビルドもありません。`index.html` か `notes.html` をブラウザで開きます。main に push すると GitHub Pages に公開されます。

動作確認はChromeのみです。

## 参考

- [UIアニメーションを心地よくするための匙加減](https://clickandmagic.com/notes/the_art_of_ui_animation)
- [Apple Human Interface Guidelines: Motion](https://developer.apple.com/design/human-interface-guidelines/motion)
- [Nielsen Norman Group: Animation Duration](https://www.nngroup.com/articles/animation-duration/)
