#!/usr/bin/env bash
# 新建一篇文章骨架：scripts/new_article.sh <slug> <parent-category-id> [title]
# 会在 content/articles/<slug>/ 下创建 images/ 与 index.md，并校验 parent 是否存在于 tree.json。
set -euo pipefail

ROOT="${KNOWLEDGE_ROOT:-/home/ubuntu/coding/knowledge}"
SLUG="${1:?usage: new_article.sh <slug> <parent-category-id> [title]}"
PARENT="${2:?usage: new_article.sh <slug> <parent-category-id> [title]}"
TITLE="${3:-}"
DIR="$ROOT/content/articles/$SLUG"

if [ ! -f "$ROOT/content/tree.json" ]; then
  echo "tree.json not found at $ROOT/content/tree.json" >&2
  exit 1
fi

if ! grep -q "\"id\": *\"$PARENT\"" "$ROOT/content/tree.json"; then
  echo "parent '$PARENT' does not exist in tree.json" >&2
  exit 1
fi

mkdir -p "$DIR/images"
if [ -f "$DIR/index.md" ]; then
  echo "index.md already exists at $DIR/index.md" >&2
  exit 1
fi

cat > "$DIR/index.md" <<EOF
---
title: "$TITLE"
slug: $SLUG
parent: $PARENT
link:
venue:
date: $(date +%F)
authors:
tags: []
summary: ""
---

## 论文信息

- **论文地址**：
- **代码地址**：
- **项目主页**：
- **作者与机构**：

> **审稿人速览**：一句话结论 + 最关键的数字 + 最大的疑点。

## 1. Research Problem

## 2. Prior Work

## 3. Core Intuition

## 4. Method

## 5. 相比其他工作的增量

## 6. 多个改进中哪个最有效

## 7. 不足与开放问题
EOF

echo "created $DIR/index.md (parent: $PARENT)"
