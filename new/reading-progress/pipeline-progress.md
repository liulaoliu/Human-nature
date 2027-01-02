# 阅读材料流水线进度表

更新时间：2027-01-02T10:54:43.895Z

状态口径（每篇独立推进，词库只追加/合并，不改写已有字段，不跑项目原 API）：

- `待处理`：已导入 SQLite，尚未开始
- `挑词完成`：离线一键挑词（选词→词典补齐→例句→原形校正→混淆项）已落库
- `AI轮次中`：已生成 D指导指导指导 工作包并应用了部分轮次
- `完成`：自动标词、查词补齐、翻译、语言点全部应用，且待办任务为 0（lite 模式）
- `跳过（非正文）`：脚注/索引/年表/图表/附录/参考书目等非正文，不做 AI 翻译（state.done.skipped=true）

## 各书总览

| 书 | 已导入篇数 | 已完成 | AI轮次中 | 待处理 | 导入时间 |
| --- | --- | --- | --- | --- | --- |
| autobiography-of-charles-darwin | 8 | 8 | 0 | 0 | 2026-12-30T11:50:03.050Z |
| elements-of-style | 27 | 27 | 0 | 0 | 2026-12-30T09:27:25.414Z |
| the-outline-of-history | 332 | 293 | 39 | 0 | 2026-12-31T09:43:58.122Z |
| the-story-of-mankind | 66 | 0 | 66 | 0 | 2027-01-01T07:14:42.827Z |

## autobiography-of-charles-darwin

- 源文件：assets/英语书/一些阅读材料/04_GitHub精选/02_通识与世界观_GITenberg/The Autobiography of Charles Darwin - Charles Darwin.epub
- 进度：8/8 完成，0 进行中，0 待处理

| # | 篇名 | 句数 | 字数 | 挑词 | AI轮次 (ok/fail) | 状态 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Edited by his Son Francis Darwin | 191 | 30308 | picked 135/fresh 115/committed 115/enrich 0/conf 0 | 1:69/0 | 完成 |
| 2 | CAMBRIDGE 1828-1831. | 140 | 21487 | picked 92/fresh 63/committed 63/enrich 115/conf 24 | 1:52/0 2:2/0 | 完成 |
| 3 | "VOYAGE OF THE 'BEAGLE' FROM DECEMBER 27, 1831, TO OCTOBER 2, 1836." | 71 | 12808 | picked 44/fresh 27/committed 27/enrich 63/conf 7 | 1:26/0 2:2/0 | 完成 |
| 4 | FROM MY RETURN TO ENGLAND (OCTOBER 2, 1836) TO MY MARRIAGE (JANUARY 29 | 24 | 3429 | picked 12/fresh 9/committed 9/enrich 27/conf 5 | 1:10/0 2:1/0 | 完成 |
| 5 | FROM MY MARRIAGE, JANUARY 29, 1839, AND RESIDENCE IN UPPER GOWER STREE | 115 | 13628 | picked 68/fresh 0/committed 0/enrich 0/conf 0 | 1:43/0 2:2/0 | 完成 |
| 6 | RESIDENCE AT DOWN FROM SEPTEMBER 14, 1842, TO THE PRESENT TIME, 1876. | 12 | 1671 | picked 8/fresh 6/committed 6/enrich 40/conf 6 | 1:5/0 2:2/0 | 完成 |
| 7 | MY SEVERAL PUBLICATIONS. | 158 | 26809 | picked 97/fresh 61/committed 61/enrich 54/conf 4 | 1:58/0 2:2/0 | 完成 |
| 8 | WRITTEN MAY 1ST, 1881. | 96 | 16526 | picked 79/fresh 0/committed 0/enrich 61/conf 9 | 1:35/0 2:1/0 | 完成 |

## elements-of-style

- 源文件：I:\Examples\Stutterer\assets\英语书\一些阅读材料\01_通识与世界观\06_写作\The Elements of Style - William Strunk.epub
- 进度：27/27 完成，0 进行中，0 待处理

| # | 篇名 | 句数 | 字数 | 挑词 | AI轮次 (ok/fail) | 状态 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | I. INTRODUCTORY | 19 | 2857 | picked 4/fresh 4/committed 4/enrich 26/conf 6 | 1:12/0 2:4/0 3:3/0 3:3/0 | 完成 |
| 2 | 1. Form the possessive singular of nouns by adding 's. | 12 | 605 | picked 4/fresh 0/committed 0/enrich 4/conf 0 | 1:12/0 2:3/0 3:4/0 4:1/0 4:1/0 | 完成 |
| 3 | 2. In a series of three or more terms with a single conjunction, use a | 7 | 302 | picked 0/fresh 0/committed 0/enrich 3/conf 1 | 1:7/0 2:1/0 3:3/0 | 完成 |
| 4 | 3. Enclose parenthetic expressions between commas. | 36 | 3269 | picked 9/fresh 6/committed 6/enrich 3/conf 0 | 1:16/0 2:5/0 3:3/0 | 完成 |
| 5 | 4. Place a comma before a conjunction introducing a co-ordinate clause | 27 | 2888 | picked 11/fresh 11/committed 11/enrich 0/conf 0 | 1:20/0 2:3/0 3:4/0 4:1/0 5:1/0 5:1/0 | 完成 |
| 6 | 5. Do not join independent clauses by a comma. | 25 | 2072 | picked 7/fresh 3/committed 3/enrich 5/conf 0 | 1:14/0 2:5/0 3:3/0 | 完成 |
| 7 | 6. Do not break sentences in two. | 11 | 868 | picked 3/fresh 3/committed 3/enrich 11/conf 0 | 1:12/0 | 完成 |
| 8 | 7. A participial phrase at the beginning of a sentence must refer to t | 8 | 673 | picked 5/fresh 5/committed 5/enrich 4/conf 1 | 1:12/0 2:1/0 3:2/0 | 完成 |
| 9 | 8. Make the paragraph the unit of composition: one paragraph to each t | 52 | 2876 | picked 4/fresh 3/committed 3/enrich 5/conf 0 | 1:21/1 1:22/0 2:4/0 | 完成 |
| 10 | 9. As a rule, begin each paragraph with a topic sentence, end it in co | 54 | 5778 | picked 26/fresh 23/committed 23/enrich 4/conf 0 | 1:24/0 2:4/0 3:1/0 3:2/0 | 完成 |
| 11 | 10. Use the active voice. | 20 | 1975 | picked 9/fresh 5/committed 5/enrich 5/conf 1 | 1:18/0 2:1/0 | 完成 |
| 12 | 11. Put statements in positive form. | 13 | 815 | picked 6/fresh 3/committed 3/enrich 3/conf 0 | 1:14/0 2:5/0 3:3/0 | 完成 |
| 13 | 12. Use definite, specific, concrete language. | 27 | 3033 | picked 17/fresh 14/committed 14/enrich 7/conf 0 | 1:18/0 2:5/0 3:3/0 | 完成 |
| 14 | 13. Omit needless words. | 9 | 1035 | picked 4/fresh 3/committed 3/enrich 8/conf 0 | 1:8/0 2:4/0 | 完成 |
| 15 | 14. Avoid a succession of loose sentences: | 11 | 1828 | picked 11/fresh 8/committed 8/enrich 14/conf 2 | 1:14/0 2:2/0 3:3/0 | 完成 |
| 16 | 15. Express co-ordinate ideas in similar form. | 18 | 2155 | picked 6/fresh 4/committed 4/enrich 4/conf 0 | 1:12/0 1:12/0 2:5/0 3:3/0 4:3/0 | 完成 |
| 17 | 16. Keep related words together. | 13 | 1444 | picked 8/fresh 4/committed 4/enrich 4/conf 0 | 1:10/0 2:5/0 3:3/0 | 完成 |
| 18 | 17. In summaries, keep to one tense. | 16 | 2367 | picked 9/fresh 8/committed 8/enrich 25/conf 6 | 1:12/0 2:4/0 3:1/0 4:2/0 5:2/0 | 完成 |
| 19 | 18. Place the emphatic words of a sentence at the end. | 16 | 1888 | picked 10/fresh 6/committed 6/enrich 8/conf 2 | 1:12/0 2:4/0 | 完成 |
| 20 | IV. A FEW MATTERS OF FORM | 65 | 4546 | picked 25/fresh 21/committed 21/enrich 6/conf 0 | 1:28/0 2:6/0 3:6/0 4:2/0 5:2/0 | 完成 |
| 21 | V. WORDS AND EXPRESSIONS COMMONLY MISUSED | 227 | 15413 | picked 93/fresh 59/committed 59/enrich 12/conf 0 | 1:83/0 2:8/0 3:3/0 | 完成 |
| 22 | VI. SPELLING | 10 | 1161 | picked 9/fresh 7/committed 7/enrich 21/conf 2 | 1:8/0 2:5/0 3:3/0 | 完成 |
| 23 | WORDS OFTEN MISSPELLED | 68 | 944 | picked 13/fresh 11/committed 11/enrich 0/conf 0 | 1:29/0 2:6/0 3:3/0 4:1/0 | 完成 |
| 24 | I. Punctuate: | 12 | 1717 | picked 18/fresh 14/committed 14/enrich 0/conf 0 | 1:10/0 2:4/0 | 完成 |
| 25 | II. Explain the difference in meaning: | 7 | 201 | picked 2/fresh 1/committed 1/enrich 0/conf 0 | 1:8/0 2:4/0 | 完成 |
| 26 | III. Explain and correct the errors in punctuation: | 12 | 848 | picked 5/fresh 4/committed 4/enrich 0/conf 0 | 1:6/2 1:8/0 2:5/0 | 完成 |
| 27 | IV. Point out and correct the faults in the following sentences: | 52 | 3038 | picked 8/fresh 8/committed 8/enrich 0/conf 0 | 1:24/0 2:4/0 3:3/0 | 完成 |

## the-outline-of-history

- 源文件：assets\英语书\一些阅读材料\01_通识与世界观\01_历史与文明\The Outline of History - H. G. Wells.epub
- 进度：293/332 完成，39 进行中，0 待处理

| # | 篇名 | 句数 | 字数 | 挑词 | AI轮次 (ok/fail) | 状态 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | THE OUTLINE OF HISTORY | 16 | 475 | picked 0/fresh 0/committed 0/enrich 12/conf 1 | 1:7/0 2:1/0 | 完成 |
| 2 | INTRODUCTION | 151 | 11893 | picked 78/fresh 60/committed 60/enrich 0/conf 0 | 1:55/0 2:2/0 | 完成 |
| 3 | I THE EARTH IN SPACE AND TIME | 66 | 8215 | picked 24/fresh 18/committed 18/enrich 60/conf 15 | 1:24/0 2:1/0 | 完成 |
| 4 | § 1 | 77 | 11476 | picked 52/fresh 38/committed 38/enrich 18/conf 4 | 1:29/0 2:2/0 | 完成 |
| 5 | § 2 | 16 | 2114 | picked 13/fresh 5/committed 5/enrich 38/conf 8 | 1:8/0 2:2/0 | 完成 |
| 6 | III NATURAL SELECTION AND THE CHANGES OF SPECIES | 82 | 11414 | picked 41/fresh 25/committed 25/enrich 5/conf 0 | 1:30/0 2:2/0 | 完成 |
| 7 | § 1 | 29 | 4417 | picked 24/fresh 15/committed 15/enrich 25/conf 5 | 1:5/0 | 完成 |
| 8 | § 2 | 43 | 5527 | picked 36/fresh 24/committed 24/enrich 15/conf 5 | 1:3/0 | 完成 |
| 9 | § 1 | 71 | 10194 | picked 46/fresh 25/committed 25/enrich 24/conf 6 | 1:5/0 | 完成 |
| 10 | § 2 | 6 | 724 | picked 5/fresh 3/committed 3/enrich 25/conf 1 | 1:4/0 2:1/0 | 完成 |
| 11 | § 3 | 23 | 3838 | picked 19/fresh 8/committed 8/enrich 3/conf 0 | 1:5/0 | 完成 |
| 12 | § 4 | 16 | 2220 | picked 12/fresh 8/committed 8/enrich 8/conf 0 | 1:6/0 2:2/0 | 完成 |
| 13 | VI THE AGE OF REPTILES | 10 | 154 | picked 0/fresh 0/committed 0/enrich 8/conf 3 | 1:3/0 2:1/0 | 完成 |
| 14 | § 1 | 53 | 7187 | picked 55/fresh 33/committed 33/enrich 0/conf 0 | 1:5/0 | 完成 |
| 15 | § 2 | 10 | 1123 | picked 7/fresh 6/committed 6/enrich 33/conf 7 | 1:4/0 2:2/0 | 完成 |
| 16 | § 3 | 12 | 1677 | picked 13/fresh 10/committed 10/enrich 6/conf 3 | 1:4/0 2:2/0 | 完成 |
| 17 | § 4 | 29 | 3973 | picked 25/fresh 8/committed 8/enrich 10/conf 4 | 1:5/0 | 完成 |
| 18 | § 5 | 30 | 4244 | picked 36/fresh 12/committed 12/enrich 8/conf 0 | 1:5/0 | 完成 |
| 19 | VII THE AGE OF MAMMALS | 10 | 155 | picked 1/fresh 1/committed 1/enrich 12/conf 1 | 1:4/0 | 完成 |
| 20 | § 1 | 19 | 2655 | picked 20/fresh 6/committed 6/enrich 1/conf 0 | 1:6/0 2:2/0 | 完成 |
| 21 | § 2 | 33 | 5818 | picked 37/fresh 25/committed 25/enrich 6/conf 1 | 1:5/0 | 完成 |
| 22 | § 3 | 21 | 3005 | picked 24/fresh 15/committed 15/enrich 25/conf 4 | 1:6/0 2:2/0 | 完成 |
| 23 | § 4 | 23 | 2752 | picked 23/fresh 10/committed 10/enrich 15/conf 3 | 1:5/0 | 完成 |
| 24 | § 5 | 11 | 528 | picked 1/fresh 1/committed 1/enrich 10/conf 3 | 1:4/0 2:2/0 | 完成 |
| 25 | VIII THE ANCESTRY OF MAN[20] | 10 | 176 | picked 0/fresh 0/committed 0/enrich 1/conf 0 | 1:3/0 2:1/0 | 完成 |
| 26 | § 1 | 44 | 5963 | picked 32/fresh 17/committed 17/enrich 0/conf 0 | 1:3/0 | 完成 |
| 27 | § 2 | 21 | 2611 | picked 21/fresh 6/committed 6/enrich 17/conf 0 | 1:6/0 2:2/0 | 完成 |
| 28 | § 3 | 11 | 1719 | picked 9/fresh 4/committed 4/enrich 6/conf 4 | 1:4/0 2:2/0 | 完成 |
| 29 | § 4 | 28 | 3999 | picked 28/fresh 14/committed 14/enrich 4/conf 1 | 1:5/0 | 完成 |
| 30 | § 5 | 33 | 4220 | picked 23/fresh 10/committed 10/enrich 14/conf 4 | 1:5/0 | 完成 |
| 31 | § 1 | 42 | 5796 | picked 31/fresh 12/committed 12/enrich 10/conf 2 | 1:3/0 | 完成 |
| 32 | § 2 | 69 | 8634 | picked 57/fresh 36/committed 36/enrich 12/conf 3 | 1:5/0 | 完成 |
| 33 | § 3 | 7 | 1183 | picked 2/fresh 2/committed 2/enrich 36/conf 12 | 1:4/0 | 完成 |
| 34 | X THE LATER POSTGLACIAL PALÆOLITHIC MEN, THE FIRST TRUE MEN (Later Pal | 10 | 196 | picked 1/fresh 0/committed 0/enrich 2/conf 1 | 1:3/0 2:2/0 | 完成 |
| 35 | § 1 | 103 | 12448 | picked 77/fresh 52/committed 52/enrich 0/conf 0 | - | 挑词完成 |
| 36 | § 2 | 27 | 3660 | picked 16/fresh 6/committed 6/enrich 52/conf 10 | 1:3/0 2:2/0 | 完成 |
| 37 | § 3 | 51 | 5716 | picked 23/fresh 11/committed 11/enrich 6/conf 1 | 1:5/0 | 完成 |
| 38 | § 4 | 29 | 3029 | picked 19/fresh 7/committed 7/enrich 11/conf 4 | 1:5/0 | 完成 |
| 39 | § 5 | 10 | 979 | picked 7/fresh 1/committed 1/enrich 7/conf 3 | 1:4/0 2:2/0 | 完成 |
| 40 | § 1 | 51 | 6018 | picked 28/fresh 14/committed 14/enrich 1/conf 1 | 1:5/0 | 完成 |
| 41 | § 2 | 8 | 1581 | picked 11/fresh 4/committed 4/enrich 14/conf 3 | 1:4/0 2:2/0 | 完成 |
| 42 | § 3 | 99 | 11904 | picked 74/fresh 45/committed 45/enrich 4/conf 0 | - | 挑词完成 |
| 43 | § 4 | 24 | 3536 | picked 23/fresh 10/committed 10/enrich 45/conf 18 | 1:5/0 | 完成 |
| 44 | § 5 | 13 | 1642 | picked 9/fresh 4/committed 4/enrich 10/conf 1 | 1:6/0 2:2/0 | 完成 |
| 45 | § 6 | 45 | 6413 | picked 26/fresh 11/committed 11/enrich 4/conf 3 | 1:3/0 | 完成 |
| 46 | XII EARLY THOUGHT[62] | 12 | 182 | picked 0/fresh 0/committed 0/enrich 11/conf 1 | 1:3/0 2:1/0 | 完成 |
| 47 | § 1 | 42 | 5822 | picked 24/fresh 10/committed 10/enrich 0/conf 0 | 1:3/0 | 完成 |
| 48 | § 2 | 22 | 1844 | picked 10/fresh 4/committed 4/enrich 10/conf 0 | 1:6/0 2:2/0 | 完成 |
| 49 | § 3 | 23 | 2535 | picked 19/fresh 13/committed 13/enrich 4/conf 2 | 1:5/0 | 完成 |
| 50 | § 4 | 34 | 4086 | picked 29/fresh 12/committed 12/enrich 13/conf 1 | 1:5/0 | 完成 |
| 51 | § 5 | 21 | 2413 | picked 12/fresh 5/committed 5/enrich 12/conf 2 | 1:6/0 2:2/0 | 完成 |
| 52 | § 6 | 49 | 6984 | picked 54/fresh 20/committed 20/enrich 5/conf 1 | 1:5/0 | 完成 |
| 53 | XIII THE RACES OF MANKIND | 10 | 175 | picked 0/fresh 0/committed 0/enrich 20/conf 1 | 1:3/0 2:1/0 | 完成 |
| 54 | § 1 | 60 | 8499 | picked 47/fresh 21/committed 21/enrich 0/conf 0 | 1:5/0 | 完成 |
| 55 | § 2 | 11 | 2325 | picked 13/fresh 5/committed 5/enrich 21/conf 3 | 1:4/0 2:1/0 | 完成 |
| 56 | § 3 | 18 | 3020 | picked 13/fresh 5/committed 5/enrich 5/conf 0 | 1:6/0 2:2/0 | 完成 |
| 57 | § 4 | 26 | 4571 | picked 22/fresh 11/committed 11/enrich 5/conf 0 | 1:7/0 | 完成 |
| 58 | § 5 | 5 | 679 | picked 1/fresh 0/committed 0/enrich 11/conf 4 | 1:3/0 2:1/0 | 完成 |
| 59 | XIV THE LANGUAGES OF MANKIND | 18 | 271 | picked 0/fresh 0/committed 0/enrich 0/conf 0 | 1:5/0 2:2/0 | 完成 |
| 60 | § 1 | 15 | 1914 | picked 5/fresh 2/committed 2/enrich 0/conf 0 | 1:6/0 2:1/0 | 完成 |
| 61 | § 2 | 33 | 4298 | picked 17/fresh 7/committed 7/enrich 2/conf 0 | 1:5/0 | 完成 |
| 62 | § 3 | 8 | 1746 | picked 4/fresh 1/committed 1/enrich 7/conf 2 | 1:4/0 2:2/0 | 完成 |
| 63 | § 4 | 18 | 3006 | picked 12/fresh 1/committed 1/enrich 1/conf 0 | 1:6/0 2:2/0 | 完成 |
| 64 | § 5 | 5 | 661 | picked 3/fresh 1/committed 1/enrich 1/conf 0 | 1:4/0 2:1/0 | 完成 |
| 65 | § 6 | 9 | 1375 | picked 5/fresh 3/committed 3/enrich 1/conf 0 | 1:4/0 2:2/0 | 完成 |
| 66 | § 7 | 32 | 6404 | picked 21/fresh 7/committed 7/enrich 3/conf 0 | 1:5/0 | 完成 |
| 67 | § 8 | 33 | 5289 | picked 28/fresh 12/committed 12/enrich 7/conf 1 | 1:5/0 | 完成 |
| 68 | § 9 | 5 | 980 | picked 4/fresh 1/committed 1/enrich 12/conf 2 | 1:4/0 2:1/0 | 完成 |
| 69 | § 1 | 25 | 4152 | picked 13/fresh 5/committed 5/enrich 1/conf 0 | 1:7/0 | 完成 |
| 70 | § 2 | 97 | 12548 | picked 59/fresh 27/committed 27/enrich 5/conf 1 | - | 挑词完成 |
| 71 | § 3 | 82 | 13379 | picked 72/fresh 31/committed 31/enrich 27/conf 7 | 1:5/0 | 完成 |
| 72 | XVI THE FIRST CIVILIZATIONS | 20 | 351 | picked 0/fresh 0/committed 0/enrich 31/conf 6 | 1:5/0 2:2/0 | 完成 |
| 73 | § 1 | 60 | 8998 | picked 54/fresh 24/committed 24/enrich 1/conf 0 | 1:5/0 | 完成 |
| 74 | § 2A | 26 | 3200 | picked 16/fresh 8/committed 8/enrich 24/conf 4 | 1:7/0 | 完成 |
| 75 | § 2B | 9 | 1190 | picked 7/fresh 1/committed 1/enrich 8/conf 1 | 1:4/0 2:2/0 | 完成 |
| 76 | § 2C | 3 | 743 | picked 5/fresh 1/committed 1/enrich 1/conf 0 | 1:4/0 2:1/0 | 完成 |
| 77 | §2D | 24 | 3591 | picked 17/fresh 6/committed 6/enrich 1/conf 0 | 1:5/0 | 完成 |
| 78 | §2E | 17 | 3450 | picked 13/fresh 3/committed 3/enrich 6/conf 1 | 1:6/0 2:2/0 | 完成 |
| 79 | § 3 | 52 | 8245 | picked 38/fresh 14/committed 14/enrich 3/conf 0 | 1:5/0 | 完成 |
| 80 | § 4 | 6 | 841 | picked 1/fresh 1/committed 1/enrich 14/conf 4 | 1:4/0 | 完成 |
| 81 | § 5 | 53 | 8319 | picked 28/fresh 12/committed 12/enrich 1/conf 0 | 1:5/0 | 完成 |
| 82 | § 6 | 39 | 5204 | picked 26/fresh 8/committed 8/enrich 12/conf 1 | 1:3/0 | 完成 |
| 83 | XVII SEA PEOPLES AND TRADING PEOPLES | 10 | 156 | picked 0/fresh 0/committed 0/enrich 8/conf 3 | 1:3/0 2:1/0 | 完成 |
| 84 | § 1 | 44 | 6271 | picked 36/fresh 25/committed 25/enrich 0/conf 0 | 1:3/0 | 完成 |
| 85 | § 2 | 56 | 7647 | picked 35/fresh 16/committed 16/enrich 25/conf 5 | 1:5/0 | 完成 |
| 86 | § 3 | 20 | 2661 | picked 12/fresh 6/committed 6/enrich 16/conf 2 | 1:6/0 2:2/0 | 完成 |
| 87 | § 4 | 34 | 4355 | picked 25/fresh 14/committed 14/enrich 7/conf 1 | 1:5/0 | 完成 |
| 88 | § 5 | 27 | 2653 | picked 14/fresh 7/committed 7/enrich 14/conf 3 | 1:5/0 | 完成 |
| 89 | § 1 | 54 | 8046 | picked 41/fresh 25/committed 25/enrich 7/conf 4 | 1:5/0 | 完成 |
| 90 | § 2 | 15 | 2204 | picked 18/fresh 9/committed 9/enrich 25/conf 4 | 1:6/0 2:2/0 | 完成 |
| 91 | § 3 | 14 | 2017 | picked 13/fresh 4/committed 4/enrich 9/conf 3 | 1:6/0 2:2/0 | 完成 |
| 92 | § 4 | 46 | 5744 | picked 35/fresh 23/committed 23/enrich 4/conf 0 | 1:3/0 | 完成 |
| 93 | XIX GODS AND STARS, PRIESTS AND KINGS | 16 | 279 | picked 2/fresh 1/committed 1/enrich 23/conf 5 | 1:6/0 2:2/0 | 完成 |
| 94 | § 1 | 33 | 4330 | picked 31/fresh 15/committed 15/enrich 1/conf 0 | 1:5/0 | 完成 |
| 95 | § 2 | 41 | 6330 | picked 42/fresh 20/committed 20/enrich 15/conf 3 | 1:3/0 | 完成 |
| 96 | § 3[136] | 19 | 3246 | picked 21/fresh 8/committed 8/enrich 20/conf 2 | 1:6/0 2:2/0 | 完成 |
| 97 | § 4 | 16 | 2421 | picked 17/fresh 10/committed 10/enrich 8/conf 0 | 1:6/0 2:2/0 | 完成 |
| 98 | § 5[139] | 38 | 5326 | picked 33/fresh 21/committed 21/enrich 11/conf 1 | 1:3/0 | 完成 |
| 99 | § 6 | 52 | 7162 | picked 41/fresh 21/committed 21/enrich 21/conf 1 | 1:5/0 | 完成 |
| 100 | § 7[143] | 57 | 7132 | picked 45/fresh 24/committed 24/enrich 21/conf 0 | 1:5/0 | 完成 |
| 101 | § 8 | 12 | 1761 | picked 9/fresh 2/committed 2/enrich 24/conf 3 | 1:4/0 2:2/0 | 完成 |
| 102 | XX SERFS, SLAVES, SOCIAL CLASSES, AND FREE INDIVIDUALS | 16 | 277 | picked 1/fresh 0/committed 0/enrich 2/conf 0 | 1:5/0 2:1/0 | 完成 |
| 103 | § 1 | 34 | 4981 | picked 22/fresh 10/committed 10/enrich 0/conf 0 | 1:5/0 | 完成 |
| 104 | § 2 | 48 | 5981 | picked 35/fresh 18/committed 18/enrich 10/conf 1 | 1:3/0 | 完成 |
| 105 | § 3 | 34 | 5447 | picked 24/fresh 10/committed 10/enrich 18/conf 2 | 1:5/0 | 完成 |
| 106 | § 4 | 51 | 7286 | picked 45/fresh 18/committed 18/enrich 10/conf 2 | 1:5/0 | 完成 |
| 107 | § 5 | 40 | 6040 | picked 54/fresh 17/committed 17/enrich 18/conf 3 | 1:3/0 | 完成 |
| 108 | § 6 | 23 | 3933 | picked 25/fresh 3/committed 3/enrich 17/conf 0 | 1:5/0 | 完成 |
| 109 | § 7 | 28 | 4464 | picked 33/fresh 9/committed 9/enrich 3/conf 0 | 1:5/0 | 完成 |
| 110 | § 8 | 21 | 4545 | picked 27/fresh 7/committed 7/enrich 9/conf 2 | 1:6/0 2:2/0 | 完成 |
| 111 | XXI THE HEBREW SCRIPTURES AND THE PROPHETS[157] | 8 | 159 | picked 1/fresh 1/committed 1/enrich 7/conf 3 | 1:4/0 2:2/0 | 完成 |
| 112 | § 1 | 124 | 16775 | picked 81/fresh 26/committed 26/enrich 1/conf 1 | - | 挑词完成 |
| 113 | § 2 | 77 | 12899 | picked 79/fresh 33/committed 33/enrich 26/conf 4 | 1:5/0 | 完成 |
| 114 | § 3 | 35 | 4874 | picked 27/fresh 6/committed 6/enrich 33/conf 8 | 1:3/0 | 完成 |
| 115 | § 4 | 41 | 6265 | picked 36/fresh 14/committed 14/enrich 6/conf 0 | 1:3/0 | 完成 |
| 116 | XXII THE GREEKS AND THE PERSIANS[169] | 20 | 338 | picked 4/fresh 2/committed 2/enrich 14/conf 1 | 1:6/0 2:2/0 | 完成 |
| 117 | § 1 | 40 | 7439 | picked 28/fresh 8/committed 8/enrich 2/conf 1 | 1:3/0 | 完成 |
| 118 | § 2 | 53 | 6808 | picked 47/fresh 14/committed 14/enrich 8/conf 0 | 1:5/0 | 完成 |
| 119 | § 3 | 111 | 17095 | picked 88/fresh 43/committed 43/enrich 14/conf 2 | - | 挑词完成 |
| 120 | § 4 | 29 | 3539 | picked 16/fresh 5/committed 5/enrich 43/conf 3 | 1:5/0 | 完成 |
| 121 | § 5 | 46 | 6433 | picked 30/fresh 6/committed 6/enrich 5/conf 1 | 1:3/0 | 完成 |
| 122 | § 6 | 56 | 13258 | picked 39/fresh 19/committed 19/enrich 6/conf 1 | 1:5/0 | 完成 |
| 123 | § 7 | 78 | 10353 | picked 47/fresh 27/committed 27/enrich 19/conf 4 | 1:5/0 | 完成 |
| 124 | § 8 | 15 | 2654 | picked 14/fresh 0/committed 0/enrich 6/conf 0 | 1:6/0 2:1/0 | 完成 |
| 125 | § 9 | 7 | 947 | picked 3/fresh 0/committed 0/enrich 1/conf 0 | 1:4/0 2:1/0 | 完成 |
| 126 | § 10 | 44 | 5373 | picked 26/fresh 0/committed 0/enrich 9/conf 1 | 1:3/0 | 完成 |
| 127 | XXIII GREEK THOUGHT AND LITERATURE[182] | 16 | 270 | picked 3/fresh 0/committed 0/enrich 2/conf 1 | 1:6/0 2:2/0 | 完成 |
| 128 | § 1 | 114 | 15724 | picked 117/fresh 0/committed 0/enrich 62/conf 5 | - | 挑词完成 |
| 129 | § 2 | 14 | 2716 | picked 19/fresh 0/committed 0/enrich 8/conf 0 | 1:6/0 2:2/0 | 完成 |
| 130 | § 3 | 31 | 4029 | picked 27/fresh 16/committed 16/enrich 0/conf 0 | 1:5/0 | 完成 |
| 131 | § 4 | 27 | 3752 | picked 15/fresh 0/committed 0/enrich 4/conf 1 | 1:5/0 | 完成 |
| 132 | § 5 | 35 | 4546 | picked 34/fresh 0/committed 0/enrich 15/conf 2 | 1:3/0 | 完成 |
| 133 | § 6 | 34 | 4306 | picked 21/fresh 0/committed 0/enrich 9/conf 2 | 1:3/0 | 完成 |
| 134 | § 7 | 16 | 1893 | picked 22/fresh 0/committed 0/enrich 8/conf 1 | 1:6/0 2:2/0 | 完成 |
| 135 | § 8 | 77 | 11420 | picked 79/fresh 0/committed 0/enrich 27/conf 6 | 1:5/0 | 完成 |
| 136 | XXIV THE CAREER OF ALEXANDER THE GREAT[195] | 16 | 271 | picked 0/fresh 0/committed 0/enrich 0/conf 0 | 1:5/0 2:2/0 | 完成 |
| 137 | § 1 | 90 | 10456 | picked 69/fresh 0/committed 0/enrich 0/conf 0 | 1:5/0 | 完成 |
| 138 | § 2 | 60 | 7953 | picked 64/fresh 0/committed 0/enrich 0/conf 0 | 1:5/0 | 完成 |
| 139 | § 3 | 151 | 16860 | picked 106/fresh 0/committed 0/enrich 0/conf 0 | - | 挑词完成 |
| 140 | § 4 | 66 | 8326 | picked 38/fresh 13/committed 13/enrich 0/conf 0 | 1:5/0 | 完成 |
| 141 | § 5 | 86 | 10113 | picked 57/fresh 0/committed 0/enrich 23/conf 5 | 1:5/0 | 完成 |
| 142 | § 6 | 16 | 2253 | picked 13/fresh 4/committed 4/enrich 0/conf 0 | 1:6/0 2:2/0 | 完成 |
| 143 | § 7 | 10 | 1960 | picked 5/fresh 2/committed 2/enrich 4/conf 1 | 1:4/0 2:2/0 | 完成 |
| 144 | § 8 | 29 | 4709 | picked 31/fresh 12/committed 12/enrich 2/conf 1 | 1:5/0 | 完成 |
| 145 | § 1 | 104 | 14337 | picked 73/fresh 29/committed 29/enrich 12/conf 0 | - | 挑词完成 |
| 146 | § 2 | 7 | 1254 | picked 11/fresh 4/committed 4/enrich 29/conf 3 | 1:4/0 2:1/0 | 完成 |
| 147 | § 3 | 47 | 7658 | picked 43/fresh 19/committed 19/enrich 4/conf 1 | 1:3/0 | 完成 |
| 148 | XXVI THE RISE AND SPREAD OF BUDDHISM[211] | 14 | 232 | picked 0/fresh 0/committed 0/enrich 19/conf 2 | 1:5/0 2:2/0 | 完成 |
| 149 | § 1 | 99 | 10876 | picked 75/fresh 29/committed 29/enrich 0/conf 0 | - | 挑词完成 |
| 150 | § 2 | 36 | 3943 | picked 28/fresh 13/committed 13/enrich 29/conf 2 | 1:3/0 | 完成 |
| 151 | § 3 | 60 | 8119 | picked 62/fresh 22/committed 22/enrich 13/conf 1 | 1:5/0 | 完成 |
| 152 | § 4 | 94 | 12589 | picked 86/fresh 24/committed 24/enrich 22/conf 3 | 1:5/0 | 完成 |
| 153 | § 5 | 60 | 8745 | picked 48/fresh 19/committed 19/enrich 24/conf 4 | 1:5/0 | 完成 |
| 154 | § 6 | 28 | 3382 | picked 33/fresh 11/committed 11/enrich 19/conf 1 | 1:5/0 | 完成 |
| 155 | § 7 | 8 | 1424 | picked 6/fresh 3/committed 3/enrich 11/conf 4 | 1:4/0 2:2/0 | 完成 |
| 156 | XXVII THE TWO WESTERN REPUBLICS[224] | 18 | 335 | picked 1/fresh 1/committed 1/enrich 3/conf 0 | 1:6/0 2:2/0 | 完成 |
| 157 | § 1 | 88 | 12271 | picked 60/fresh 22/committed 22/enrich 1/conf 1 | 1:5/0 | 完成 |
| 158 | § 2[228] | 169 | 26350 | picked 118/fresh 34/committed 34/enrich 22/conf 4 | - | 挑词完成 |
| 159 | § 3 | 9 | 1330 | picked 7/fresh 1/committed 1/enrich 34/conf 2 | 1:4/0 2:1/0 | 完成 |
| 160 | § 4 | 13 | 1831 | picked 16/fresh 1/committed 1/enrich 1/conf 0 | 1:6/0 2:1/0 | 完成 |
| 161 | § 5 | 69 | 8581 | picked 53/fresh 21/committed 21/enrich 1/conf 0 | 1:5/0 | 完成 |
| 162 | § 6 | 75 | 10914 | picked 58/fresh 19/committed 19/enrich 21/conf 2 | 1:5/0 | 完成 |
| 163 | § 7 | 69 | 8791 | picked 60/fresh 23/committed 23/enrich 19/conf 1 | 1:5/0 | 完成 |
| 164 | § 8 | 22 | 2784 | picked 17/fresh 5/committed 5/enrich 23/conf 5 | 1:5/0 | 完成 |
| 165 | § 9 | 64 | 9960 | picked 58/fresh 21/committed 21/enrich 5/conf 0 | 1:5/0 | 完成 |
| 166 | XXVIII FROM TIBERIUS GRACCHUS TO THE GOD EMPEROR IN ROME | 14 | 262 | picked 0/fresh 0/committed 0/enrich 21/conf 3 | 1:5/0 2:2/0 | 完成 |
| 167 | § 1 | 42 | 7799 | picked 69/fresh 15/committed 15/enrich 0/conf 0 | 1:3/0 | 完成 |
| 168 | § 2 | 43 | 4815 | picked 27/fresh 6/committed 6/enrich 15/conf 6 | 1:3/0 | 完成 |
| 169 | § 3 | 91 | 13438 | picked 96/fresh 34/committed 34/enrich 6/conf 0 | 1:5/0 | 完成 |
| 170 | § 4 | 40 | 6870 | picked 47/fresh 12/committed 12/enrich 34/conf 4 | 1:3/0 | 完成 |
| 171 | § 5 | 53 | 8173 | picked 67/fresh 30/committed 30/enrich 12/conf 0 | 1:5/0 | 完成 |
| 172 | § 6 | 54 | 7610 | picked 68/fresh 33/committed 33/enrich 30/conf 5 | 1:5/0 | 完成 |
| 173 | § 7 | 43 | 7787 | picked 49/fresh 8/committed 8/enrich 33/conf 2 | 1:3/0 | 完成 |
| 174 | XXIX THE CÆSARS BETWEEN THE SEA AND THE GREAT PLAINS OF THE OLD WORLD[ | 12 | 239 | picked 1/fresh 0/committed 0/enrich 8/conf 0 | 1:3/0 2:1/0 | 完成 |
| 175 | § 1 | 88 | 13318 | picked 81/fresh 22/committed 22/enrich 0/conf 0 | 1:5/0 | 完成 |
| 176 | § 2 | 147 | 23380 | picked 162/fresh 60/committed 60/enrich 22/conf 0 | - | 挑词完成 |
| 177 | § 3 | 38 | 4833 | picked 37/fresh 15/committed 15/enrich 60/conf 4 | 1:3/0 | 完成 |
| 178 | § 4[262] | 136 | 20355 | picked 103/fresh 30/committed 30/enrich 15/conf 3 | - | 挑词完成 |
| 179 | § 5 | 113 | 15006 | picked 105/fresh 29/committed 29/enrich 30/conf 3 | - | 挑词完成 |
| 180 | § 6 | 50 | 8517 | picked 44/fresh 13/committed 13/enrich 29/conf 7 | 1:5/0 | 完成 |
| 181 | XXX THE BEGINNINGS, THE RISE, AND THE DIVISIONS OF CHRISTIANITY | 21 | 411 | picked 2/fresh 2/committed 2/enrich 13/conf 1 | 1:6/0 2:2/0 | 完成 |
| 182 | § 1 | 46 | 6736 | picked 42/fresh 13/committed 13/enrich 2/conf 0 | 1:3/0 | 完成 |
| 183 | § 2 | 149 | 20306 | picked 132/fresh 50/committed 50/enrich 13/conf 1 | - | 挑词完成 |
| 184 | § 3 | 24 | 5568 | picked 45/fresh 13/committed 13/enrich 50/conf 11 | 1:5/0 | 完成 |
| 185 | § 4 | 41 | 5176 | picked 36/fresh 13/committed 13/enrich 13/conf 0 | 1:3/0 | 完成 |
| 186 | § 5[286] | 102 | 15813 | picked 110/fresh 41/committed 41/enrich 13/conf 3 | - | 挑词完成 |
| 187 | § 6 | 45 | 8745 | picked 75/fresh 33/committed 33/enrich 41/conf 5 | 1:3/0 | 完成 |
| 188 | § 7 | 40 | 5666 | picked 51/fresh 21/committed 21/enrich 33/conf 3 | 1:3/0 | 完成 |
| 189 | § 8 | 70 | 9524 | picked 58/fresh 13/committed 13/enrich 21/conf 2 | 1:5/0 | 完成 |
| 190 | § 9 | 60 | 7989 | picked 59/fresh 17/committed 17/enrich 13/conf 3 | 1:5/0 | 完成 |
| 191 | § 10 | 58 | 9315 | picked 59/fresh 23/committed 23/enrich 17/conf 1 | 1:5/0 | 完成 |
| 192 | XXXI SEVEN CENTURIES IN ASIA (CIRCA 50 B.C. TO A.D. 650) | 18 | 312 | picked 1/fresh 1/committed 1/enrich 23/conf 2 | 1:6/0 2:2/0 | 完成 |
| 193 | § 1 | 31 | 4461 | picked 21/fresh 7/committed 7/enrich 1/conf 0 | 1:5/0 | 完成 |
| 194 | § 2 | 39 | 5942 | picked 28/fresh 8/committed 8/enrich 7/conf 0 | 1:3/0 | 完成 |
| 195 | § 3 | 39 | 7544 | picked 69/fresh 24/committed 24/enrich 8/conf 2 | 1:3/0 | 完成 |
| 196 | § 4 | 20 | 1607 | picked 16/fresh 6/committed 6/enrich 24/conf 2 | 1:6/0 2:2/0 | 完成 |
| 197 | § 5 | 43 | 5502 | picked 39/fresh 10/committed 10/enrich 6/conf 0 | 1:3/0 | 完成 |
| 198 | § 6 | 29 | 4661 | picked 19/fresh 3/committed 3/enrich 10/conf 1 | 1:5/0 | 完成 |
| 199 | § 7[311] | 79 | 9775 | picked 48/fresh 8/committed 8/enrich 3/conf 0 | 1:5/0 | 完成 |
| 200 | § 8 | 79 | 13651 | picked 83/fresh 25/committed 25/enrich 8/conf 0 | 1:5/0 | 完成 |
| 201 | § 9[316] | 76 | 12020 | picked 71/fresh 20/committed 20/enrich 25/conf 2 | 1:5/0 | 完成 |
| 202 | THE OUTLINE OF HISTORY | 16 | 476 | picked 0/fresh 0/committed 0/enrich 20/conf 2 | 1:5/0 2:1/0 | 完成 |
| 203 | XXXII MUHAMMAD AND ISLAM[319] | 16 | 295 | picked 1/fresh 1/committed 1/enrich 0/conf 0 | 1:6/0 2:2/0 | 完成 |
| 204 | § 1 | 40 | 6044 | picked 38/fresh 8/committed 8/enrich 1/conf 0 | 1:3/0 | 完成 |
| 205 | § 2 | 71 | 8322 | picked 63/fresh 19/committed 19/enrich 8/conf 0 | 1:5/0 | 完成 |
| 206 | § 3 | 94 | 12543 | picked 92/fresh 30/committed 30/enrich 19/conf 2 | 1:5/0 | 完成 |
| 207 | § 4 | 40 | 6108 | picked 63/fresh 11/committed 11/enrich 30/conf 6 | 1:3/0 | 完成 |
| 208 | § 5 | 87 | 10988 | picked 81/fresh 21/committed 21/enrich 11/conf 1 | 1:5/0 | 完成 |
| 209 | § 6 | 97 | 15219 | picked 105/fresh 22/committed 22/enrich 21/conf 3 | - | 挑词完成 |
| 210 | § 7 | 46 | 8212 | picked 64/fresh 18/committed 18/enrich 22/conf 1 | 1:3/0 | 完成 |
| 211 | § 8 | 81 | 11174 | picked 73/fresh 29/committed 29/enrich 18/conf 5 | 1:5/0 | 完成 |
| 212 | § 1 | 19 | 3718 | picked 29/fresh 5/committed 5/enrich 29/conf 3 | 1:6/0 2:3/0 | 完成 |
| 213 | § 2 | 47 | 6642 | picked 48/fresh 16/committed 16/enrich 5/conf 1 | 1:3/0 | 完成 |
| 214 | § 3 | 33 | 4817 | picked 24/fresh 4/committed 4/enrich 16/conf 2 | 1:5/0 | 完成 |
| 215 | § 4 | 72 | 10084 | picked 47/fresh 9/committed 9/enrich 4/conf 0 | 1:5/0 | 完成 |
| 216 | § 5 | 59 | 7716 | picked 56/fresh 11/committed 11/enrich 9/conf 2 | 1:5/0 | 完成 |
| 217 | § 6 | 38 | 5550 | picked 34/fresh 8/committed 8/enrich 11/conf 2 | 1:3/0 | 完成 |
| 218 | § 7 | 34 | 4922 | picked 35/fresh 12/committed 12/enrich 8/conf 3 | 1:3/0 | 完成 |
| 219 | § 8 | 85 | 13550 | picked 75/fresh 14/committed 14/enrich 12/conf 0 | 1:5/0 | 完成 |
| 220 | § 9 | 46 | 8081 | picked 65/fresh 14/committed 14/enrich 14/conf 4 | 1:3/0 | 完成 |
| 221 | § 10 | 119 | 16954 | picked 145/fresh 39/committed 39/enrich 14/conf 3 | - | 挑词完成 |
| 222 | §11 | 45 | 5466 | picked 45/fresh 7/committed 7/enrich 39/conf 1 | 1:3/0 | 完成 |
| 223 | § 12 | 56 | 7150 | picked 61/fresh 12/committed 12/enrich 7/conf 0 | 1:5/0 | 完成 |
| 224 | § 13[359] | 108 | 15796 | picked 133/fresh 34/committed 34/enrich 12/conf 2 | - | 挑词完成 |
| 225 | § 14 | 72 | 10689 | picked 61/fresh 17/committed 17/enrich 34/conf 3 | 1:5/0 | 完成 |
| 226 | XXXIV THE GREAT EMPIRE OF JENGIS KHAN AND HIS SUCCESSORS (The Age of t | 22 | 426 | picked 0/fresh 0/committed 0/enrich 17/conf 4 | 1:5/0 | 完成 |
| 227 | § 1 | 31 | 5392 | picked 32/fresh 4/committed 4/enrich 0/conf 0 | 1:5/0 | 完成 |
| 228 | § 2 | 75 | 10361 | picked 61/fresh 11/committed 11/enrich 4/conf 0 | 1:5/0 | 完成 |
| 229 | § 3 | 88 | 12650 | picked 74/fresh 21/committed 21/enrich 11/conf 3 | 1:5/0 | 完成 |
| 230 | § 4 | 63 | 10233 | picked 61/fresh 14/committed 14/enrich 21/conf 3 | 1:5/0 | 完成 |
| 231 | § 5 | 15 | 1943 | picked 14/fresh 1/committed 1/enrich 14/conf 1 | 1:6/0 2:2/0 | 完成 |
| 232 | § 5A | 5 | 749 | picked 6/fresh 1/committed 1/enrich 1/conf 0 | 1:4/0 2:1/0 | 完成 |
| 233 | § 5B | 7 | 919 | picked 8/fresh 1/committed 1/enrich 1/conf 0 | 1:4/0 2:2/0 | 完成 |
| 234 | § 5C | 21 | 3488 | picked 24/fresh 1/committed 1/enrich 1/conf 0 | 1:6/0 2:3/0 3:1/0 | 完成 |
| 235 | § 5D | 26 | 3638 | picked 27/fresh 5/committed 5/enrich 1/conf 0 | 1:7/0 | 完成 |
| 236 | § 5E[367] | 75 | 10449 | picked 61/fresh 13/committed 13/enrich 5/conf 0 | 1:5/0 | 完成 |
| 237 | § 5F | 16 | 2217 | picked 22/fresh 11/committed 11/enrich 13/conf 2 | 1:6/0 2:2/0 | 完成 |
| 238 | § 1 | 94 | 16649 | picked 90/fresh 11/committed 11/enrich 11/conf 1 | 1:5/0 | 完成 |
| 239 | § 2 | 78 | 11536 | picked 87/fresh 15/committed 15/enrich 11/conf 2 | 1:5/0 | 完成 |
| 240 | § 3 | 75 | 10810 | picked 78/fresh 22/committed 22/enrich 15/conf 3 | 1:5/0 | 完成 |
| 241 | § 4 | 33 | 3334 | picked 16/fresh 3/committed 3/enrich 22/conf 4 | 1:5/0 | 完成 |
| 242 | § 5 | 102 | 14774 | picked 90/fresh 19/committed 19/enrich 3/conf 0 | - | 挑词完成 |
| 243 | § 6 | 139 | 20836 | picked 157/fresh 47/committed 47/enrich 19/conf 1 | - | 挑词完成 |
| 244 | § 7 | 75 | 12740 | picked 82/fresh 15/committed 15/enrich 47/conf 5 | 1:5/0 | 完成 |
| 245 | § 8 | 135 | 17947 | picked 74/fresh 16/committed 16/enrich 15/conf 2 | - | 挑词完成 |
| 246 | § 9 | 63 | 8293 | picked 55/fresh 9/committed 9/enrich 16/conf 3 | 1:5/0 | 完成 |
| 247 | § 10 | 11 | 1918 | picked 10/fresh 1/committed 1/enrich 9/conf 1 | 1:4/0 2:2/0 | 完成 |
| 248 | § 11A | 46 | 6189 | picked 47/fresh 6/committed 6/enrich 1/conf 0 | 1:3/0 | 完成 |
| 249 | § 11B | 4 | 607 | picked 5/fresh 1/committed 1/enrich 6/conf 0 | 1:4/0 2:1/0 | 完成 |
| 250 | § 11C | 18 | 2879 | picked 28/fresh 4/committed 4/enrich 1/conf 0 | 1:6/0 2:2/0 | 完成 |
| 251 | XXXVI PRINCES, PARLIAMENTS, AND POWERS | 24 | 469 | picked 0/fresh 0/committed 0/enrich 4/conf 0 | 1:5/0 | 完成 |
| 252 | § 1 | 43 | 5600 | picked 38/fresh 6/committed 6/enrich 0/conf 0 | 1:3/0 | 完成 |
| 253 | § 2 | 154 | 23591 | picked 126/fresh 41/committed 41/enrich 6/conf 0 | - | 挑词完成 |
| 254 | § 3 | 66 | 8956 | picked 67/fresh 17/committed 17/enrich 41/conf 8 | 1:5/0 | 完成 |
| 255 | § 4 | 38 | 6850 | picked 43/fresh 8/committed 8/enrich 17/conf 5 | 1:3/0 | 完成 |
| 256 | § 5 | 81 | 12384 | picked 88/fresh 22/committed 22/enrich 8/conf 0 | 1:5/0 | 完成 |
| 257 | § 6 | 63 | 12276 | picked 82/fresh 17/committed 17/enrich 22/conf 4 | 1:5/0 | 完成 |
| 258 | § 7 | 48 | 5935 | picked 33/fresh 7/committed 7/enrich 17/conf 2 | 1:3/0 | 完成 |
| 259 | § 8 | 48 | 7063 | picked 35/fresh 8/committed 8/enrich 7/conf 0 | 1:3/0 | 完成 |
| 260 | § 9 | 50 | 7051 | picked 44/fresh 5/committed 5/enrich 8/conf 2 | 1:5/0 | 完成 |
| 261 | § 10 | 32 | 4786 | picked 30/fresh 3/committed 3/enrich 5/conf 0 | 1:5/0 | 完成 |
| 262 | § 11 | 77 | 16138 | picked 114/fresh 23/committed 23/enrich 3/conf 1 | 1:5/0 | 完成 |
| 263 | § 12[415] | 117 | 17433 | picked 96/fresh 18/committed 18/enrich 23/conf 2 | - | 挑词完成 |
| 264 | § 1[418] | 27 | 4029 | picked 34/fresh 10/committed 10/enrich 18/conf 2 | 1:5/0 | 完成 |
| 265 | § 2 | 70 | 10363 | picked 50/fresh 15/committed 15/enrich 10/conf 3 | 1:5/0 | 完成 |
| 266 | § 3 | 77 | 11328 | picked 59/fresh 16/committed 16/enrich 15/conf 1 | 1:5/0 | 完成 |
| 267 | § 4 | 34 | 4470 | picked 30/fresh 7/committed 7/enrich 16/conf 4 | 1:3/0 | 完成 |
| 268 | § 5 | 82 | 12689 | picked 62/fresh 14/committed 14/enrich 7/conf 1 | 1:5/0 | 完成 |
| 269 | § 6 | 87 | 13654 | picked 90/fresh 18/committed 18/enrich 14/conf 3 | 1:5/0 | 完成 |
| 270 | § 7[434] | 47 | 7843 | picked 76/fresh 13/committed 13/enrich 18/conf 4 | 1:3/0 | 完成 |
| 271 | § 8 | 49 | 5545 | picked 27/fresh 8/committed 8/enrich 13/conf 2 | 1:5/0 | 完成 |
| 272 | § 9 | 138 | 16991 | picked 128/fresh 43/committed 43/enrich 8/conf 0 | - | 挑词完成 |
| 273 | § 10 | 163 | 20022 | picked 122/fresh 30/committed 30/enrich 43/conf 10 | - | 挑词完成 |
| 274 | § 11 | 110 | 12131 | picked 97/fresh 22/committed 22/enrich 30/conf 6 | - | 挑词完成 |
| 275 | § 12 | 39 | 6134 | picked 47/fresh 10/committed 10/enrich 22/conf 4 | 1:3/0 | 完成 |
| 276 | § 13 | 126 | 19606 | picked 121/fresh 29/committed 29/enrich 10/conf 3 | - | 挑词完成 |
| 277 | § 1 | 18 | 2321 | picked 25/fresh 4/committed 4/enrich 29/conf 1 | 1:6/0 2:2/0 | 完成 |
| 278 | § 2 | 84 | 11237 | picked 63/fresh 18/committed 18/enrich 4/conf 0 | 1:5/0 | 完成 |
| 279 | § 3 | 102 | 12923 | picked 78/fresh 28/committed 28/enrich 18/conf 3 | - | 挑词完成 |
| 280 | § 4 | 144 | 16450 | picked 129/fresh 27/committed 27/enrich 28/conf 4 | - | 挑词完成 |
| 281 | § 5 | 59 | 8042 | picked 68/fresh 14/committed 14/enrich 27/conf 4 | 1:5/0 | 完成 |
| 282 | § 6 | 83 | 9982 | picked 89/fresh 26/committed 26/enrich 14/conf 2 | 1:5/0 | 完成 |
| 283 | § 7[455] | 64 | 10024 | picked 51/fresh 9/committed 9/enrich 26/conf 2 | 1:5/0 | 完成 |
| 284 | XXXIX THE REALITIES AND IMAGINATIONS OF THE NINETEENTH CENTURY[457] | 26 | 577 | picked 1/fresh 1/committed 1/enrich 9/conf 1 | 1:7/0 | 完成 |
| 285 | § 1 | 134 | 20457 | picked 99/fresh 27/committed 27/enrich 1/conf 0 | - | 挑词完成 |
| 286 | § 2 | 83 | 14104 | picked 81/fresh 11/committed 11/enrich 27/conf 1 | 1:5/0 | 完成 |
| 287 | § 3 | 29 | 4793 | picked 24/fresh 4/committed 4/enrich 11/conf 2 | 1:5/0 | 完成 |
| 288 | § 4 | 113 | 19012 | picked 105/fresh 29/committed 29/enrich 4/conf 0 | - | 挑词完成 |
| 289 | § 5 | 75 | 12755 | picked 73/fresh 17/committed 17/enrich 29/conf 1 | 1:5/0 | 完成 |
| 290 | § 6[469] | 136 | 21839 | picked 131/fresh 26/committed 26/enrich 17/conf 0 | - | 挑词完成 |
| 291 | § 7 | 16 | 2585 | picked 10/fresh 3/committed 3/enrich 26/conf 2 | 1:6/0 2:2/0 | 完成 |
| 292 | § 8 | 147 | 23949 | picked 125/fresh 19/committed 19/enrich 3/conf 0 | - | 挑词完成 |
| 293 | § 9 | 121 | 19290 | picked 124/fresh 15/committed 15/enrich 19/conf 4 | - | 挑词完成 |
| 294 | § 10 | 52 | 8123 | picked 60/fresh 10/committed 10/enrich 14/conf 3 | 1:5/0 | 完成 |
| 295 | § 11 | 70 | 9493 | picked 63/fresh 13/committed 13/enrich 10/conf 1 | 1:5/0 | 完成 |
| 296 | § 12 | 10 | 2215 | picked 12/fresh 3/committed 3/enrich 13/conf 1 | 1:4/0 2:2/0 | 完成 |
| 297 | § 13 | 29 | 5597 | picked 36/fresh 8/committed 8/enrich 3/conf 0 | 1:5/0 | 完成 |
| 298 | XL THE INTERNATIONAL CATASTROPHE OF 1914[489] | 30 | 729 | picked 0/fresh 0/committed 0/enrich 8/conf 0 | 1:5/0 | 完成 |
| 299 | § 1 | 23 | 4262 | picked 26/fresh 8/committed 8/enrich 0/conf 0 | 1:5/0 | 完成 |
| 300 | § 2 | 148 | 20047 | picked 138/fresh 22/committed 22/enrich 8/conf 0 | - | 挑词完成 |
| 301 | § 3 | 95 | 15291 | picked 120/fresh 14/committed 14/enrich 22/conf 2 | 1:5/0 | 完成 |
| 302 | § 4 | 19 | 3252 | picked 21/fresh 2/committed 2/enrich 14/conf 0 | 1:6/0 2:2/0 | 完成 |
| 303 | § 5 | 13 | 2682 | picked 21/fresh 1/committed 1/enrich 2/conf 0 | 1:6/0 2:2/0 | 完成 |
| 304 | § 6 | 61 | 9889 | picked 52/fresh 10/committed 10/enrich 1/conf 1 | 1:5/0 | 完成 |
| 305 | § 7 | 79 | 11332 | picked 69/fresh 14/committed 14/enrich 10/conf 3 | 1:5/0 | 完成 |
| 306 | § 8[501] | 144 | 22273 | picked 124/fresh 24/committed 24/enrich 14/conf 2 | - | 挑词完成 |
| 307 | § 9 | 107 | 13980 | picked 99/fresh 19/committed 19/enrich 24/conf 3 | - | 挑词完成 |
| 308 | § 10 | 164 | 23961 | picked 136/fresh 23/committed 23/enrich 19/conf 3 | - | 挑词完成 |
| 309 | § 11[517] | 231 | 32477 | picked 197/fresh 44/committed 44/enrich 23/conf 3 | - | 挑词完成 |
| 310 | § 12 | 46 | 7108 | picked 44/fresh 14/committed 14/enrich 44/conf 4 | 1:3/0 | 完成 |
| 311 | § 13 | 33 | 7545 | picked 51/fresh 8/committed 8/enrich 14/conf 3 | 1:5/0 | 完成 |
| 312 | § 14 | 79 | 10061 | picked 63/fresh 0/committed 0/enrich 1/conf 0 | 1:5/0 | 完成 |
| 313 | § 15 | 61 | 7625 | picked 57/fresh 14/committed 14/enrich 13/conf 2 | 1:5/0 | 完成 |
| 314 | § 1 | 50 | 8442 | picked 60/fresh 6/committed 6/enrich 14/conf 3 | 1:5/0 | 完成 |
| 315 | § 2 | 40 | 6813 | picked 45/fresh 8/committed 8/enrich 6/conf 0 | 1:3/0 | 完成 |
| 316 | § 3 | 23 | 4145 | picked 23/fresh 4/committed 4/enrich 8/conf 1 | 1:5/0 | 完成 |
| 317 | § 4 | 89 | 15862 | picked 109/fresh 14/committed 14/enrich 4/conf 0 | 1:5/0 | 完成 |
| 318 | § 5 | 7 | 1106 | picked 6/fresh 1/committed 1/enrich 14/conf 0 | 1:4/0 2:2/0 | 完成 |
| 319 | CHRONOLOGICAL TABLE | 22 | 2895 | picked 8/fresh 1/committed 1/enrich 1/conf 0 | - | 跳过（非正文） |
| 320 | INDEX | 9 | 2136 | picked 24/fresh 15/committed 15/enrich 1/conf 0 | - | 跳过（非正文） |
| 321 | TIME CHARTS AND CHRONOLOGICAL TABLE | 22 | 15417 | picked 28/fresh 16/committed 16/enrich 15/conf 3 | - | 跳过（非正文） |
| 322 | TIME CHARTS AND CHRONOLOGICAL TABLE | 35 | 15718 | picked 35/fresh 18/committed 18/enrich 16/conf 3 | - | 跳过（非正文） |
| 323 | TIME CHARTS AND CHRONOLOGICAL TABLE | 27 | 16387 | picked 29/fresh 8/committed 8/enrich 18/conf 5 | - | 跳过（非正文） |
| 324 | TIME CHARTS AND CHRONOLOGICAL TABLE | 26 | 17123 | picked 30/fresh 6/committed 6/enrich 8/conf 1 | - | 跳过（非正文） |
| 325 | TIME CHARTS AND CHRONOLOGICAL TABLE | 51 | 15706 | picked 30/fresh 13/committed 13/enrich 6/conf 1 | - | 跳过（非正文） |
| 326 | TIME CHARTS AND CHRONOLOGICAL TABLE | 25 | 16237 | picked 38/fresh 15/committed 15/enrich 13/conf 3 | - | 跳过（非正文） |
| 327 | TIME CHARTS AND CHRONOLOGICAL TABLE | 27 | 16275 | picked 53/fresh 18/committed 18/enrich 15/conf 2 | - | 跳过（非正文） |
| 328 | TIME CHARTS AND CHRONOLOGICAL TABLE | 48 | 16464 | picked 62/fresh 18/committed 18/enrich 18/conf 2 | - | 跳过（非正文） |
| 329 | TIME CHARTS AND CHRONOLOGICAL TABLE | 26 | 16155 | picked 32/fresh 10/committed 10/enrich 18/conf 3 | - | 跳过（非正文） |
| 330 | TIME CHARTS AND CHRONOLOGICAL TABLE | 26 | 12112 | picked 19/fresh 8/committed 8/enrich 10/conf 4 | - | 跳过（非正文） |
| 331 | FOOTNOTES: | 1884 | 153184 | picked 763/fresh 243/committed 243/enrich 8/conf 0 | - | 跳过（非正文） |
| 332 | FOOTNOTES: | 1 | 280 | picked 3/fresh 1/committed 1/enrich 243/conf 39 | - | 跳过（非正文） |

## the-story-of-mankind

- 源文件：assets\英语书\一些阅读材料\01_通识与世界观\01_历史与文明\The Story of Mankind - Hendrik Willem van Loon.epub
- 进度：0/66 完成，66 进行中，0 待处理

| # | 篇名 | 句数 | 字数 | 挑词 | AI轮次 (ok/fail) | 状态 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | For Hansje and Willem: | 127 | 9440 | picked 35/fresh 16/committed 16/enrich 3/conf 180 | - | 挑词完成 |
| 2 | THE SETTING OF THE STAGE | 66 | 8169 | picked 31/fresh 11/committed 11/enrich 16/conf 7 | - | 挑词完成 |
| 3 | OUR EARLIEST ANCESTORS | 33 | 3808 | picked 19/fresh 7/committed 7/enrich 11/conf 6 | - | 挑词完成 |
| 4 | PREHISTORIC MAN BEGINS TO MAKE THINGS FOR HIMSELF. | 54 | 4401 | picked 10/fresh 4/committed 4/enrich 7/conf 2 | - | 挑词完成 |
| 5 | THE EGYPTIANS INVENT THE ART OF WRITING AND THE RECORD OF HISTORY BEGI | 78 | 8044 | picked 23/fresh 6/committed 6/enrich 4/conf 0 | - | 挑词完成 |
| 6 | THE BEGINNING OF CIVILISATION IN THE VALLEY OF THE NILE | 39 | 5870 | picked 23/fresh 5/committed 5/enrich 6/conf 1 | - | 挑词完成 |
| 7 | THE RISE AND FALL OF EGYPT | 25 | 3150 | picked 7/fresh 1/committed 1/enrich 5/conf 1 | - | 挑词完成 |
| 8 | MESOPOTAMIA—THE SECOND CENTRE OF EASTERN CIVILISATION | 14 | 1612 | picked 6/fresh 1/committed 1/enrich 1/conf 0 | - | 挑词完成 |
| 9 | THE SUMERIANS | 38 | 5711 | picked 23/fresh 4/committed 4/enrich 1/conf 0 | - | 挑词完成 |
| 10 | THE STORY OF MOSES, THE LEADER OF THE JEWISH PEOPLE | 30 | 4230 | picked 19/fresh 3/committed 3/enrich 4/conf 1 | - | 挑词完成 |
| 11 | THE PHOENICIANS WHO GAVE US OUR ALPHABET | 22 | 2286 | picked 4/fresh 0/committed 0/enrich 3/conf 0 | - | 挑词完成 |
| 12 | THE INDO-EUROPEAN PERSIANS CONQUER THE SEMITIC AND THE EGYPTIAN WORLD | 20 | 3081 | picked 7/fresh 0/committed 0/enrich 0/conf 0 | - | 挑词完成 |
| 13 | THE AEGEAN SEA | 33 | 5090 | picked 24/fresh 2/committed 2/enrich 0/conf 0 | - | 挑词完成 |
| 14 | THE GREEKS | 23 | 3126 | picked 13/fresh 1/committed 1/enrich 2/conf 1 | - | 挑词完成 |
| 15 | THE GREEK CITIES THAT WERE REALLY STATES | 39 | 5141 | picked 15/fresh 4/committed 4/enrich 1/conf 1 | - | 挑词完成 |
| 16 | GREEK SELF-GOVERNMENT | 45 | 5148 | picked 18/fresh 5/committed 5/enrich 4/conf 2 | - | 挑词完成 |
| 17 | HOW THE GREEKS LIVED | 43 | 6678 | picked 24/fresh 10/committed 10/enrich 5/conf 1 | - | 挑词完成 |
| 18 | THE ORIGINS OF THE THEATRE, THE FIRST FORM OF PUBLIC AMUSEMENT | 31 | 4954 | picked 16/fresh 4/committed 4/enrich 10/conf 3 | - | 挑词完成 |
| 19 | THE PERSIAN WARS | 75 | 7749 | picked 22/fresh 2/committed 2/enrich 4/conf 0 | - | 挑词完成 |
| 20 | ATHENS vs. SPARTA | 38 | 3324 | picked 10/fresh 3/committed 3/enrich 2/conf 0 | - | 挑词完成 |
| 21 | ALEXANDER THE GREAT | 53 | 7476 | picked 23/fresh 5/committed 5/enrich 3/conf 0 | - | 挑词完成 |
| 22 | ROME AND CARTHAGE | 197 | 22071 | picked 86/fresh 20/committed 20/enrich 5/conf 1 | - | 挑词完成 |
| 23 | HOW ROME HAPPENED | 38 | 3982 | picked 18/fresh 5/committed 5/enrich 20/conf 4 | - | 挑词完成 |
| 24 | THE ROMAN EMPIRE | 184 | 17006 | picked 60/fresh 15/committed 15/enrich 5/conf 1 | - | 挑词完成 |
| 25 | THE STORY OF JOSHUA OF NAZARETH, WHOM THE GREEKS CALLED JESUS | 72 | 7778 | picked 23/fresh 1/committed 1/enrich 15/conf 3 | - | 挑词完成 |
| 26 | THE TWILIGHT OF ROME | 83 | 8990 | picked 45/fresh 5/committed 5/enrich 1/conf 0 | - | 挑词完成 |
| 27 | HOW ROME BECAME THE CENTRE OF THE CHRISTIAN WORLD | 107 | 11808 | picked 54/fresh 8/committed 8/enrich 5/conf 2 | - | 挑词完成 |
| 28 | MOHAMMED | 75 | 9976 | picked 41/fresh 7/committed 7/enrich 8/conf 0 | - | 挑词完成 |
| 29 | CHARLEMAGNE | 68 | 8305 | picked 29/fresh 8/committed 8/enrich 7/conf 1 | - | 挑词完成 |
| 30 | THE NORSEMEN | 29 | 3241 | picked 9/fresh 1/committed 1/enrich 8/conf 1 | - | 挑词完成 |
| 31 | FEUDALISM | 45 | 6043 | picked 27/fresh 5/committed 5/enrich 1/conf 0 | - | 挑词完成 |
| 32 | CHIVALRY | 33 | 4303 | picked 24/fresh 6/committed 6/enrich 5/conf 2 | - | 挑词完成 |
| 33 | POPE vs. EMPEROR | 85 | 10456 | picked 43/fresh 4/committed 4/enrich 6/conf 1 | - | 挑词完成 |
| 34 | THE CRUSADES | 65 | 7549 | picked 31/fresh 4/committed 4/enrich 4/conf 0 | - | 挑词完成 |
| 35 | WHY THE PEOPLE OF THE MIDDLE AGES SAID THAT "CITY AIR IS FREE AIR" | 172 | 18076 | picked 77/fresh 23/committed 23/enrich 4/conf 0 | - | 挑词完成 |
| 36 | MEDIAEVAL SELF-GOVERNMENT | 56 | 8185 | picked 33/fresh 8/committed 8/enrich 23/conf 7 | - | 挑词完成 |
| 37 | THE MEDIAEVAL WORLD | 99 | 14002 | picked 69/fresh 17/committed 17/enrich 8/conf 1 | - | 挑词完成 |
| 38 | MEDIAEVAL TRADE | 76 | 11046 | picked 35/fresh 5/committed 5/enrich 17/conf 3 | - | 挑词完成 |
| 39 | THE RENAISSANCE | 227 | 23172 | picked 96/fresh 25/committed 25/enrich 5/conf 1 | - | 挑词完成 |
| 40 | THE AGE OF EXPRESSION | 58 | 7836 | picked 36/fresh 7/committed 7/enrich 25/conf 9 | - | 挑词完成 |
| 41 | THE GREAT DISCOVERIES | 172 | 23108 | picked 84/fresh 20/committed 20/enrich 7/conf 1 | - | 挑词完成 |
| 42 | CONCERNING BUDDHA AND CONFUCIUS | 135 | 15418 | picked 51/fresh 7/committed 7/enrich 20/conf 0 | - | 挑词完成 |
| 43 | THE REFORMATION | 178 | 20075 | picked 87/fresh 18/committed 18/enrich 7/conf 1 | - | 挑词完成 |
| 44 | THE AGE OF THE GREAT RELIGIOUS CONTROVERSIES | 200 | 27305 | picked 105/fresh 16/committed 16/enrich 18/conf 1 | - | 挑词完成 |
| 45 | THE ENGLISH REVOLUTION | 222 | 28581 | picked 114/fresh 16/committed 16/enrich 16/conf 2 | - | 挑词完成 |
| 46 | THE BALANCE OF POWER | 73 | 8299 | picked 35/fresh 4/committed 4/enrich 16/conf 2 | - | 挑词完成 |
| 47 | THE RISE OF RUSSIA | 112 | 11528 | picked 37/fresh 2/committed 2/enrich 4/conf 1 | - | 挑词完成 |
| 48 | RUSSIA vs. SWEDEN | 69 | 6778 | picked 22/fresh 1/committed 1/enrich 2/conf 0 | - | 挑词完成 |
| 49 | THE RISE OF PRUSSIA | 54 | 7326 | picked 38/fresh 6/committed 6/enrich 1/conf 0 | - | 挑词完成 |
| 50 | THE MERCANTILE SYSTEM | 61 | 6363 | picked 18/fresh 3/committed 3/enrich 6/conf 2 | - | 挑词完成 |
| 51 | THE AMERICAN REVOLUTION | 94 | 12169 | picked 41/fresh 5/committed 5/enrich 3/conf 0 | - | 挑词完成 |
| 52 | THE FRENCH REVOLUTION | 211 | 26677 | picked 104/fresh 16/committed 16/enrich 5/conf 1 | - | 挑词完成 |
| 53 | NAPOLEON | 174 | 20658 | picked 81/fresh 17/committed 17/enrich 16/conf 2 | - | 挑词完成 |
| 54 | THE HOLY ALLIANCE | 165 | 21032 | picked 88/fresh 19/committed 19/enrich 17/conf 4 | - | 挑词完成 |
| 55 | THE GREAT REACTION | 106 | 14960 | picked 65/fresh 12/committed 12/enrich 19/conf 1 | - | 挑词完成 |
| 56 | NATIONAL INDEPENDENCE | 286 | 39904 | picked 148/fresh 23/committed 23/enrich 12/conf 1 | - | 挑词完成 |
| 57 | THE AGE OF THE ENGINE | 110 | 17014 | picked 60/fresh 17/committed 17/enrich 23/conf 2 | - | 挑词完成 |
| 58 | THE SOCIAL REVOLUTION | 59 | 9318 | picked 28/fresh 3/committed 3/enrich 17/conf 3 | - | 挑词完成 |
| 59 | EMANCIPATION | 103 | 14119 | picked 50/fresh 8/committed 8/enrich 3/conf 1 | - | 挑词完成 |
| 60 | THE AGE OF SCIENCE | 52 | 9477 | picked 64/fresh 13/committed 13/enrich 8/conf 2 | - | 挑词完成 |
| 61 | A CHAPTER OF ART | 190 | 25450 | picked 121/fresh 33/committed 33/enrich 13/conf 5 | - | 挑词完成 |
| 62 | COLONIAL EXPANSION AND WAR | 119 | 17229 | picked 75/fresh 13/committed 13/enrich 33/conf 7 | - | 挑词完成 |
| 63 | THE GREAT WAR WHICH WAS REALLY THE STRUGGLE FOR A NEW AND BETTER WORLD | 144 | 17010 | picked 61/fresh 6/committed 6/enrich 13/conf 2 | - | 挑词完成 |
| 64 | AS IT EVER SHALL BE | 11 | 814 | picked 8/fresh 1/committed 1/enrich 6/conf 0 | - | 挑词完成 |
| 65 | CONCERNING THE PICTURES | 29 | 4032 | picked 21/fresh 4/committed 4/enrich 1/conf 0 | - | 挑词完成 |
| 66 | AN HISTORICAL READING LIST FOR CHILDREN | 230 | 15867 | picked 71/fresh 26/committed 26/enrich 4/conf 0 | - | 挑词完成 |

## 备份与留痕

- 原始库备份：`data/backups/xueba-before-2026-12-30-reading-materials.db`、`vocab-before-2026-12-30-reading-materials.json`、`books-before-2026-12-30-reading-materials.json`
- 每本书处理前的词库基线（gzip）：`new/ai-pipeline/backup/vocab-baseline-<book>.json.gz`；每篇处理前的文档备份：`new/ai-pipeline/backup/doc-*.before-pipeline.json`
- 每篇每轮：`new/ai-pipeline/work/<book>/<NNN>/round-N/` 存 prompts + raw 答案，另有 `round-N.jobs.json`、`round-N.results.json`、`round-N.apply.json`、`round-N.apply.log.txt`
- 每篇状态：`new/ai-pipeline/state/<book>/<NNN>.json`
