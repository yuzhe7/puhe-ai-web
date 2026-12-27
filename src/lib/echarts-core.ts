/**
 * ECharts 按需注册入口（客户端动态 import）
 * 仅注册项目实际使用的 7 种系列与通用组件，避免打包全量 echarts。
 */
import * as echarts from 'echarts/core';
import {
  BarChart, LineChart, ScatterChart, RadarChart, GraphChart, HeatmapChart, SankeyChart,
} from 'echarts/charts';
import {
  GridComponent, TooltipComponent, LegendComponent, TitleComponent,
  VisualMapComponent, MarkLineComponent, MarkPointComponent, DatasetComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';

echarts.use([
  BarChart, LineChart, ScatterChart, RadarChart, GraphChart, HeatmapChart, SankeyChart,
  GridComponent, TooltipComponent, LegendComponent, TitleComponent,
  VisualMapComponent, MarkLineComponent, MarkPointComponent, DatasetComponent,
  CanvasRenderer,
]);

export { echarts };
