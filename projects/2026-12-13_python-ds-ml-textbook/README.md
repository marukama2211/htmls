# Python データ分析・機械学習 インタラクティブ参考書

Python 3.15 / NumPy 2.5 / SciPy 1.18 / statsmodels 0.15 / scikit-learn 1.10 を対象とした、一次資料ベースの体系的デジタル参考書です。

## 構成ファイル

- `interactive_textbook.html`: ブラウザでそのまま動作する単一ファイルWeb参考書（Preact + HTM 8層構成）
- `textbook/chapter_01_python_foundations.md` 〜 `chapter_08_unsupervised_and_capstone.md`: 全8章の教材本文（Markdown）
- `textbook/datasets/`: 再現可能な乱数生成スクリプトによる同梱サンプルCSV（4ファイル）
  - `sales_sample.csv`（第1章：欠損値を含む30日分の売上データ）
  - `housing_ad_sample.csv`（第4章：80件の擬似住宅価格データ）
  - `monthly_demand_sample.csv`（第5章：60ヶ月分の季節性月次需要データ）
  - `customer_churn_sample.csv`（第7〜8章：300件の顧客解約データ）

## 主な機能

1. **章・節ナビゲーションとキーワード検索**: 全8章の切り替え、完了状態の管理（`localStorage` 永続化）。
2. **理解度チェック・学習チェックリスト**: 解答・解説の初期非表示トグルと章別チェックリスト。
3. **ブラウザ内 Python 実行サンドボックス（Pyodide WebAssembly）**: `numpy`, `scipy`, `statsmodels`, `scikit-learn`, `pandas` を実際に実行し、標準出力とエラーを確認可能（初回実行時にCDNからパッケージを読み込むためネットワーク接続が必要です）。
4. **インタラクティブ統計分布ラボ**: Chart.js による正規分布（$\mu, \sigma$）のリアルタイム可視化。
5. **サンプルCSVダウンロード**: ホーム画面から各サンプルCSVを直接ダウンロード可能。
