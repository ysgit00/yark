// 행성·달·기체가 함께 쓰는 재질: 밝은 점, 바탕, 그늘, 외곽선. 외곽선은 검정이 아니라 같은 색을 어둡게 한 것
export interface Material { hi: string; body: string; shade: string; band: string; edge: string }

export const MINT: Material = { body: '#7FE6D6', shade: '#3FB7AE', hi: '#E6FFFA', band: '#62D2C2', edge: '#1F7F78' };
export const VIOLET: Material = { body: '#B7A2FF', shade: '#8468E8', hi: '#EFE8FF', band: '#A08AF5', edge: '#4E33B0' };
export const ORANGE: Material = { body: '#FFB36B', shade: '#E07A3A', hi: '#FFE7C9', band: '#F39A52', edge: '#A8481A' };
export const RED: Material = { body: '#FF6B6B', shade: '#C93A3A', hi: '#FFD0D0', band: '#E95252', edge: '#8E2020' };
export const ROCK: Material = { body: '#A39DB8', shade: '#6E6785', hi: '#D7D2E6', band: '#8E87A6', edge: '#4A4460' };
export const MOON: Material = { body: '#ECE8FF', shade: '#B9B0D9', hi: '#FFFFFF', band: '#D6CEF2', edge: '#6E62A0' };
export const PINK: Material = { body: '#FF8CC0', shade: '#D9408A', hi: '#FFD9EA', band: '#FF5FA2', edge: '#A3175A' };
export const GOLD: Material = { body: '#FFE27A', shade: '#EDA94A', hi: '#FFFBE0', band: '#FFCB5E', edge: '#A35A1C' };
export const GLASS: Material = { body: '#8FE3FF', shade: '#5FC7E8', hi: '#FFFFFF', band: '#5FC7E8', edge: '#2F6FB0' };

/** 몸 둘레의 옅은 대기 띠 */
export const HALO = '#FFFFFF66';
export const LAMP = '#FFE27A';
