import type { ComponentType } from 'react';
import QuadtreeDemo from './QuadtreeDemo';
import MotionOrderDemo from './MotionOrderDemo';

/**
 * 交互式可视化注册表。
 * 在 Markdown 里写 <div data-viz="quadtree"></div> 即可插入对应组件。
 * 新增交互图：在这里注册一个名字 -> 组件的映射。
 */
export const vizRegistry: Record<string, ComponentType> = {
  quadtree: QuadtreeDemo,
  motionOrder: MotionOrderDemo,
};
