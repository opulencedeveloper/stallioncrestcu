// One record, only in the test and walkthrough databases (D49).
export interface IClock {
  _id: string;
  // How far ahead of the real time the credit union is.
  offsetMs: number;
}
