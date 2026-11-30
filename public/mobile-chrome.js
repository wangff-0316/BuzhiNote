// 仅在确有编辑遮挡风险时隐藏底部 Dock，绝不根据滚动方向自动消失。
export function shouldHideMobileDock({editing=false,modal=false}={}) {
  return Boolean(editing || modal);
}
