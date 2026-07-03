# 看板娘 Cubism 映射表

日期：2026-07-03

## 范围

本文只定义 manifest slot/part 到未来 Cubism part/parameter 的对齐接口，供后续模型制作、资产验收和 manifest schema 升级使用。

本文不新增真实 Cubism 文件，不新增依赖，不接入 runtime，也不修改 Web 渲染链路。`cubismPartName` 和 `parameter` 是未来制作命名契约，不代表当前仓库已经存在同名 ArtMesh、Part 或 Param。

Web 的 `production-png` 仍是正式 fallback 和验收基线。Cubism 资源不能替代 Web 分层验收：透明 PNG、drawOrder、mask、seam、bbox、hash、四姿态和多视口混搭验收仍必须通过。若 Cubism 与 Web 分层结果不一致，以 Web `production-png` 验收结果为准。

## 当前 manifest 兼容说明

- 当前 v1 manifest 仅包含部分 slot：`top`、`bottom`、`legwear`、`shoes`、`necklace`、`jewelry`、`headwear`、`hairAccessory`，以及尚未拆分前后层的旧 `accessory`。
- 当前 v1 manifest 的资源仍是 `layers-imagegen` 草稿来源，不等同于 `production-png`，也没有真实 `cubismPartName` 或 `cubismMappings` 可用。
- 本表的 drawOrder band 来自换装生产规格，是未来正式 manifest 的层级契约；v1 草稿 manifest 中的临时 drawOrder 不能作为 Cubism 制作依据。
- 缺失 slot 的 fallback 原因必须写清：不是由 Cubism 自动补齐，而是因为当前 manifest 还没有该 slot、没有 `production-png`、没有 Cubism ArtMesh，或仍处于旧 `accessory` 合并 slot 过渡期。

## 命名规则

- `cubismPartName` 使用稳定 PascalCase，以 `Part` 开头，例如 `PartTopBase`。
- `parameter` 使用稳定 PascalCase，以 `Param` 开头；每个 slot 至少保留一个可关闭的 opacity 参数，例如 `ParamTopOpacity`。
- 动态参数只作为可选制作接口，例如 `ParamNecklaceSwing`，不能作为 Web 是否显示该 item 的唯一依据。
- manifest 不得根据 item id、文件名或路径推断 Cubism part；缺少映射时必须进入 missing handling。

## 映射表

| manifest slot | part role | drawOrder band | cubismPartName | parameter | fallback PNG strategy | missing handling |
| --- | --- | --- | --- | --- | --- | --- |
| `hairBack` | `back`、`tail-back`、`side-back` | `100-149` | `PartHairBack` | `ParamHairBackOpacity`，可选 `ParamHairBackSwing` | 使用同 slot 的 Web `production-png` 后发层；当前 v1 manifest 无该 slot，fallback 原因是发型后层尚未拆分和未验收。 | 缺 Cubism 时继续显示 Web PNG；缺 `production-png` 时保持基础模型默认后发，不展示换装项。 |
| `hair` | `base`、`side` | `800-829` | `PartHairMain` | `ParamHairOpacity`，可选 `ParamHairSway` | 使用同 slot 的 Web `production-png` 发型主体层；当前 v1 manifest 无该 slot，fallback 原因是发型主体尚未纳入衣柜 manifest。 | 缺 Cubism 时不得从 `hairFront` 或 `hairBack` 拼接推断；缺 PNG 时保持默认发型。 |
| `hairFront` | `front`、`bangs`、`side-front` | `830-859` | `PartHairFront` | `ParamHairFrontOpacity`，可选 `ParamHairFrontSway` | 使用同 slot 的 Web `production-png` 刘海前层；当前 v1 manifest 无该 slot，fallback 原因是前发遮挡 mask 和验收链路未落地。 | 缺 Cubism 时继续 Web PNG；缺 PNG 时保留默认刘海，不能用帽子或发饰遮挡补洞。 |
| `topBack` | `back`、`cape-back`、`hood-back` | `300-349` | `PartTopBack` | `ParamTopBackOpacity`，可选 `ParamTopBackSwing` | 使用 `layers-production/topBack/<item>/<part>/q-companion-<pose>.png`；当前 v1 manifest 只有 `top`，fallback 原因是上衣后片未拆 slot。 | 缺该 slot 时只渲染已验收的 `top` PNG，不自动复制前片到后片。 |
| `top` | `base`、`sleeve-left`、`sleeve-right`、`hem` | `600-649` | `PartTopBase` | `ParamTopOpacity`，可选 `ParamTopBreathFollow` | 当前 v1 有 `top` 但来源为草稿 `layers-imagegen`；正式 fallback 必须是同 item 的 Web `production-png` 上衣主体层。 | 缺 Cubism 时继续 Web PNG；缺正式 PNG 或 hash 时 item 不进入正式衣柜。 |
| `topFront` | `front`、`collar`、`ribbon`、`jacket-front` | `650-699` | `PartTopFront` | `ParamTopFrontOpacity`，可选 `ParamTopFrontSwing` | 使用 `layers-production/topFront/<item>/<part>/q-companion-<pose>.png`；当前 v1 manifest 无该 slot，fallback 原因是领口、飘带、门襟仍未从 `top` 拆出。 | 缺前层时不得提高 `top` drawOrder 遮挡；只能隐藏该前层或等待生产 PNG。 |
| `bottom` | `base`、`skirt-front`、`skirt-back-visible`、`pants` | `500-549` | `PartBottom` | `ParamBottomOpacity`，可选 `ParamBottomSwing` | 当前 v1 有 `bottom` 但来源为草稿 `layers-imagegen`；正式 fallback 必须是 Web `production-png` 下装层。 | 缺 Cubism 时继续 Web PNG；缺正式 PNG 时不允许用整身图或上衣层补位。 |
| `legwear` | `base`、`left-leg`、`right-leg`、`cuff` | `400-449` | `PartLegwear` | `ParamLegwearOpacity` | 当前 v1 有 `legwear` 但来源为草稿 `layers-imagegen`；正式 fallback 必须是 Web `production-png` 袜子层。 | 缺 Cubism 时继续 Web PNG；缺 PNG 时保持腿部默认状态，不能把皮肤色烘焙进袜层。 |
| `shoes` | `base`、`left-shoe`、`right-shoe`、`sole` | `450-499` | `PartShoes` | `ParamShoesOpacity` | 当前 v1 有 `shoes` 但来源为草稿 `layers-imagegen`；正式 fallback 必须是 Web `production-png` 鞋层。 | 缺 Cubism 时继续 Web PNG；缺 PNG 时保持默认鞋或隐藏 item，不能复制其他 pose。 |
| `headwear` | `base`、`brim`、`crown`、`veil` | `860-889` | `PartHeadwear` | `ParamHeadwearOpacity`，可选 `ParamHeadwearTiltFollow` | 当前 v1 有 `headwear` 但来源为草稿 `layers-imagegen`；正式 fallback 必须是 Web `production-png` 帽饰层。 | 缺 Cubism 时继续 Web PNG；缺 PNG 时隐藏帽饰，不能把帽子合入发型 PNG。 |
| `hairAccessory` | `clip`、`bow`、`pin`、`flower` | `890-919` | `PartHairAccessory` | `ParamHairAccessoryOpacity`，可选 `ParamHairAccessorySwing` | 当前 v1 有 `hairAccessory` 但来源为草稿 `layers-imagegen`；正式 fallback 必须是 Web `production-png` 发饰层。 | 缺 Cubism 时继续 Web PNG；缺 PNG 时隐藏发饰，不能重绘前发边缘。 |
| `necklace` | `chain`、`pendant`、`choker` | `700-729` | `PartNecklace` | `ParamNecklaceOpacity`，可选 `ParamNecklaceSwing` | 当前 v1 有 `necklace` 但来源为草稿 `layers-imagegen`；正式 fallback 必须是 Web `production-png` 颈饰层。 | 缺 Cubism 时继续 Web PNG；缺 PNG 时隐藏颈饰，不能把颈部皮肤画入饰品层。 |
| `jewelry` | `earring-left`、`earring-right`、`bracelet`、`ring` | `730-759` | `PartJewelry` | `ParamJewelryOpacity`，可选 `ParamJewelrySwing` | 当前 v1 有 `jewelry` 但来源为草稿 `layers-imagegen`；正式 fallback 必须是 Web `production-png` 饰品层。 | 缺 Cubism 时继续 Web PNG；缺 PNG 时隐藏小饰品，不能放大 drawOrder 规避遮挡。 |
| `accessoryBack` | `bag-back`、`wing-back`、`tail-back`、`prop-back` | `150-199` | `PartAccessoryBack` | `ParamAccessoryBackOpacity`，可选 `ParamAccessoryBackSwing` | 使用 `layers-production/accessoryBack/<item>/<part>/q-companion-<pose>.png`；当前 v1 只有旧 `accessory`，fallback 原因是背后道具未拆前后层。 | 过渡期只允许旧 `accessory` 继续按已验收 PNG 和 drawOrder 渲染；缺后层时不从前层复制。 |
| `accessoryFront` | `bag-front`、`strap-front`、`held-prop`、`prop-front` | `920-949` | `PartAccessoryFront` | `ParamAccessoryFrontOpacity`，可选 `ParamAccessoryFrontSwing` | 使用 `layers-production/accessoryFront/<item>/<part>/q-companion-<pose>.png`；当前 v1 只有旧 `accessory`，fallback 原因是前景道具和肩带前段尚未拆 slot。 | 过渡期只允许旧 `accessory` 继续按已验收 PNG 和 drawOrder 渲染；缺前层时隐藏该 part，不用 CSS 或 Cubism 参数强行覆盖。 |

## 统一 missing handling

- 缺 `cubismPartName`：未来 Cubism runtime 必须将该 slot 的 Cubism 显示视为不可用，记录可定位日志，并回退到 Web `production-png`。
- 缺 `parameter`：不得默认常开 Cubism part；必须将 Cubism 该 slot 参数视为 `0`，避免未绑定 ArtMesh 泄漏到组合中。
- 缺 Web `production-png`：不能回退到 `layers-imagegen`、截图、整身图或远端图片；该 item 不进入正式混搭。
- 缺 drawOrder band：不能用异常大 drawOrder、CSS z-index 或 Cubism Part 顺序修补；必须补齐 manifest 契约后再验收。
- 旧 `accessory` 迁移：按资产意图拆为 `accessoryBack` 或 `accessoryFront` 后重新跑 Web 分层验收，不能仅改 Cubism 名称视为完成。

## 未来 manifest 记录建议

未来 schema 可在每个 part 或 `cubismMappings` 中保存以下只读映射信息：

```json
{
  "slot": "top",
  "partRole": "base",
  "drawOrderBand": [600, 649],
  "cubismPartName": "PartTopBase",
  "parameter": "ParamTopOpacity",
  "fallbackSourceMode": "production-png"
}
```

该记录只描述映射，不携带 Cubism 文件路径、不加载模型、不声明 runtime 行为。正式可用状态仍由 `sourceMode: production-png`、`approvalStatus: approved`、`approvedForMixAndMatch: true` 和 Web 分层验收共同决定。
