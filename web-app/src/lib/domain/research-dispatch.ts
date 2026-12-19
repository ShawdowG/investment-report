export interface ResearchDispatch {
  id: string;
  title: string;
  body: string;
  ticker?: string;
  type?: "research" | "theory" | "thought";
  phase?: "before_buy" | "at_buy" | "follow_up";
  metrics?: { label: string; value: string }[];
  createdAt: string;
  updatedAt?: string;
}
