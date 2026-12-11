import {ChartProvider} from "@oneteme/jquery-core";

export const STATUS_CHART_PROVIDER_BASE: Partial<ChartProvider<string, number>> = {
  stacked: true,
  series: [],
  options: {
    backgroundColor: 'transparent',
    // left: les libellés X pivotés dépassent à gauche du premier tick, containLabel ne le compense pas
    grid: { top: 16, bottom: 48, left: 20, right: 20, containLabel: true },
    xAxis: {
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { show: false },
      axisLabel: { rotate: 30, overflow: 'truncate', width: 120, fontSize: 11, interval: 'auto' }
    },
    yAxis: {
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
      axisLabel: { fontSize: 11, color: '#94a3b8' }
    },
    tooltip: {
      borderRadius: 10,
      borderWidth: 0,
      backgroundColor: 'rgba(15,23,42,0.88)',
      textStyle: { color: '#f1f5f9', fontSize: 12, whiteSpace: 'normal', width: 300 },
      confine: true
    }
  }
};

// Les utilisateurs se comptent par unité entière : l'axe Y ne doit pas afficher de demi-valeurs.
export const AUDIENCE_CHART_PROVIDER_BASE: Partial<ChartProvider<string, number>> = {
  ...STATUS_CHART_PROVIDER_BASE,
  options: {
    ...STATUS_CHART_PROVIDER_BASE.options,
    yAxis: {...STATUS_CHART_PROVIDER_BASE.options?.yAxis, minInterval: 1}
  }
};
