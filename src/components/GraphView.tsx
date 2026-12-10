import type { GraphTab } from '../types';
import { FilterBar } from './FilterBar';
import { GraphCanvas } from '../graph/GraphCanvas';

export function GraphView({ tab }: { tab: GraphTab }) {
  return (
    <div className="graph-view">
      <FilterBar />
      <div className="graph-stage">
        <GraphCanvas key={tab.id} />
      </div>
    </div>
  );
}
