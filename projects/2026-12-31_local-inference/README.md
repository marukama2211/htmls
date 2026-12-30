# LOCAL INFERENCE — Alpine Cartographic LLM

WebGPU と WebAssembly（WASM）の自動フォールバックに対応した、ビルド不要・単一HTML完結型のブラウザローカル LLM 推論アプリです。Transformers.js v4 をインライン Web Worker 内で動かし、外部サーバーへプロンプトを送らず端末側だけでテキスト生成を行います。

## 主な機能

- **日本語対応・軽量 ONNX モデル（9種）**:
  - `Qwen2.5 0.5B · JP`（約350 MB / 標準）
  - `LFM2.5 1.2B · JP特化`（約750 MB）
  - `Gemma 2 2B · JP特化`（約2.5 GB）
  - `Gemma 3 1B · 多言語`（約800 MB）
  - `Qwen3 0.6B · JP`（約450 MB） / `Qwen3 1.7B · JP+`（約2.2 GB）
  - `Qwen2.5 1.5B · JP+`（約1.1 GB）
  - `Gemma 3 270M`（約200 MB） / `SmolLM2 135M`（約100 MB）
- **バックエンド & 量子化切替**: `AUTO (GPU→CPU)` / `WEBGPU` / `WASM` と `Q4` / `Q8` / `FP16` を選択可能。WebGPU 非対応・不安定な環境では WASM へ切り替えられます。
- **リアルタイムテレメトリ & 生成制御**: 環境診断（Secure Context / WebGPU / Cache API / SharedArrayBuffer）、`requestAnimationFrame` バッチ描画による滑らかなストリーミング、`tok/s` 表示、`STOP` ボタンによる生成中断に対応。
- **UI**: Light / Dark テーマ切替、WAI-ARIA Listbox 準拠のカスタムプルダウン、320px 以上のモバイル幅に対応。

## 使い方

1. ページを開き、上部の `MODEL`・`DTYPE`・`BACKEND` を選びます（スマホ等で WebGPU の出力が崩れる場合は `WASM` または `Q8` を推奨）。
2. `LOAD MODEL` を押してモデルを読み込みます（初回のみ Hugging Face からダウンロードされ、2回目以降はブラウザキャッシュから起動します）。
3. `READY` 表示後、下部の入力欄からメッセージを送信します。必要に応じて `PARAMS` からシステムプロンプト・最大トークン数・Temperature を調整できます。
