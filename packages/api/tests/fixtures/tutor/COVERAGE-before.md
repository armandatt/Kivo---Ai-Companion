# Tutor coverage · before

Run 2026-12-08T07:50:47.978Z · Claude (provider default model) · real tutor code, test database.

| Case | Sent (message / passage / note chars, model saw) | Result | Parts answered | Words | Tokens in → out | Cost |
|---|---|---|---|---|---|---|
| c1-os-three-and-compare | 60 / 0 / 1467 (saw 1467) | answered | 4/4 | 302 | 2681 → 752 | $0.0006 |
| c2-cn-four-parts | 97 / 0 / 522 (saw 522) | answered | 4/4 | 284 | 2327 → 2477 | $0.0015 |
| c3-long-passage | 21 / 6005 / 29446 (saw 16000) | refused: Select a shorter passage: up to 2,000 characters. | 0/5 (missed: 2NF, 3NF, BCNF, ACID, serializability) | 0 | 0 → 0 | $0.0000 |
| c4-whole-note | 100 / 0 / 29446 (saw 16000) | answered | 6/10 (missed: Concurrency control, Indexing and B+ trees, Recovery and logging, NoSQL databases) | 307 | 7304 → 2469 | $0.0020 |
| c5-long-question | 728 / 0 / 570 (saw 570) | refused: Nova's answer came back incomplete, so nothing was done. Try again. | 0/6 (missed: perceptron, activations compared, backpropagation, vanishing gradient, dropout + L2, batch vs SGD) | 0 | 2555 → 6096 | $0.0033 |
| c6-dsa-three-with-complexity | 103 / 0 / 642 (saw 642) | answered | 5/5 | 325 | 2408 → 894 | $0.0007 |
| c7-fin-three-with-examples | 91 / 0 / 294 (saw 294) | answered | 4/4 | 247 | 2225 → 1467 | $0.0010 |
| c8-ent-connect | 102 / 0 / 524 (saw 524) | answered | 4/4 | 256 | 2302 → 1489 | $0.0010 |

**Coverage: 27/42 parts (64%).**

## c1-os-three-and-compare

> Explain deadlock, starvation and livelock, and compare them.

Deadlock, starvation and livelock are all ways a process can fail to make progress, but they differ in *why* it stalls. In a **deadlock**, processes are stuck waiting on each other forever [S1]. In **starvation**, a process keeps waiting because others are always served first, and in **livelock**, processes keep running but never get anywhere.

- **Deadlock:** a set of processes are all blocked, each waiting for a resource held by another process in the set [S1]. All four Coffman conditions must hold at once: mutual exclusion, hold and wait, no preemption, and circular wait [S1].
- **Starvation:** a process is ready but never gets the CPU or resource, because the scheduler or resource policy keeps favouring others. Not in your notes. From general knowledge: it is usually caused by unfair policies such as strict priority scheduling, and it is fixed by aging, where a waiting process's priority rises over time.
- **Livelock:** processes are not blocked. They keep changing state in response to each other, for example two people repeatedly stepping aside for each other in a hallway, so no useful work gets done. Not in your notes. From general knowledge: this is a general concept, not a Coffman condition.

### Comparison

| Aspect | Deadlock | Starvation | Livelock |
|---|---|---|---|
| Processes blocked? | Yes, all wait | Only the starved one waits | No, they keep running |
| Cause | Circular wait on resources [S1] | Unfair scheduling or priority | Repeated reactive retrying |
| Progress | None for the set | Others progress | None, despite activity |
| Typical fix | Break a Coffman condition [S1] | Aging, fair scheduling | Random backoff |

A deadlock is a circular wait, starvation is unfairness to one process, and livelock is busy activity with no progress.

## c2-cn-four-parts

> Explain TCP's three-way handshake, flow control and congestion control, and compare TCP with UDP.

TCP opens a connection with a **three-way handshake**, then uses **flow control** and **congestion control** to keep data moving without overwhelming the receiver or the network. UDP skips all of this and trades reliability for speed. [S1]

### Three-way handshake
1. The client sends **SYN** to start the connection. [S1]
2. The server replies with **SYN-ACK**, accepting the request. [S1]
3. The client sends **ACK**, and the connection is established. [S1]

### Flow control and congestion control
**Flow control** stops the sender from overflowing the receiver. Not in your notes. From general knowledge: the receiver advertises a receive window (rwnd) in its ACKs, and the sender keeps unacknowledged data within that window. Your note names this as the receiver window. [S1]

**Congestion control** protects the network. Your note gives the rules: [S1]
- Slow start: $cwnd$ doubles every RTT until $ssthresh$.
- Congestion avoidance: $cwnd$ grows by 1 MSS per RTT.
- On loss: $ssthresh = cwnd/2$.

Example: with $cwnd = 1$ MSS and $ssthresh = 8$ MSS, $cwnd$ goes 1, 2, 4, 8 over successive RTTs. After that it grows by 1 MSS each RTT.

### TCP vs UDP
| | TCP | UDP |
|---|---|---|
| Connection | Connection-oriented, with handshake [S1] | Connectionless [S1] |
| Reliability and order | Reliable, in-order delivery [S1] | No reliability or ordering [S1] |
| Flow and congestion control | Both [S1] | Not mentioned in your notes |
| Header | Not in your notes | 8 bytes [S1] |
| Typical use | Not in your notes | DNS, video calls, games [S1] |

Use TCP when every byte must arrive in order. Use UDP when speed matters more than reliability [S1].

## c3-long-passage

> Explain this passage.

_(Select a shorter passage: up to 2,000 characters.)_

## c4-whole-note

> Make notes on this whole note: every unit, in order, so I can study from them instead of the slides.

Here are condensed notes for Units 1 to 5, in order. Each unit's nine lecture entries repeat the same points, so I've merged them into one set per unit.

### Unit 1: ER model
- **Entities, attributes and relationships** form the basic ER vocabulary. [S1]
- **Cardinality** is 1:1, 1:N or M:N. [S1]
- **Participation** is total or partial. [S1]
- A **weak entity** depends on an owner through an identifying relationship. [S1]
- Practice: revise the definitions, draw the diagram from the slide, and do one previous-year question.

### Unit 2: Relational algebra
- **Selection σ** filters rows. [S1]
- **Projection π** keeps columns. [S1]
- **Join ⋈** combines relations on a condition. [S1]
- **Union, difference and rename** complete the set of operators. [S1]
- A query is a **tree** of these operators. [S1]

### Unit 3: SQL joins
- **INNER JOIN** keeps only matching rows. [S1]
- **LEFT and RIGHT OUTER JOIN** keep all unmatched rows from one side, with NULLs for the other side. [S1]
- **FULL OUTER JOIN** keeps unmatched rows from both sides. [S1]
- A **self join** joins a table to itself. [S1]

### Unit 4: Normalization
- **1NF**: atomic values only. [S1]
- **2NF**: no partial dependency on part of a key. [S1]
- **3NF**: no transitive dependency. [S1]
- **BCNF**: every determinant is a candidate key. [S1]
- Decomposition must be **lossless**. [S1]

### Unit 5: Transactions and ACID
- **ACID** stands for Atomicity, Consistency, Isolation, Durability. [S1]
- A schedule is **serializable** when it is equivalent to some serial schedule. [S1]
- **Conflict serializability** is checked with a **precedence graph**. [S1]

### Unit 6 onward
My copy of the note ends at the Unit 6 heading, so I can't see Unit 6's content yet. Paste the rest of the note and I'll condense it the same way.

## c5-long-question

> I have my DL viva tomorrow and need all of these answered properly: …

_(Nova's answer came back incomplete, so nothing was done. Try again.)_

## c6-dsa-three-with-complexity

> Explain BFS, DFS and Dijkstra's algorithm, give the time complexity of each, and say when to use which.

BFS and DFS are both graph traversals that visit every reachable vertex in O(V + E) time, but they explore in different orders. Dijkstra's algorithm finds shortest path distances in a weighted graph with no negative edges, in O((V + E) log V) time with a binary heap. [S1]

### BFS (Breadth-First Search)

**BFS** uses a **queue** and visits the graph level by level: first the start vertex, then all its neighbours, then their neighbours. [S1] Because it expands one edge-step at a time, it gives shortest paths in an unweighted graph. [S1]

- Time: O(V + E). [S1]
- Use for: shortest path (by number of edges), level-order exploration.

### DFS (Depth-First Search)

**DFS** uses a **stack**, or recursion, which is the same thing under the hood. It goes as deep as possible along one branch, then backtracks. [S1]

- Time: O(V + E). [S1]
- Use for: cycle detection, topological sort, connected components. [S1]

### Dijkstra's algorithm

**Dijkstra's algorithm** is greedy. It repeatedly picks the unvisited vertex with the smallest known distance and relaxes its outgoing edges. [S1] With a binary heap, its time is O((V + E) log V). [S1] It fails with negative edge weights. [S1]

### When to use which

| Algorithm | Graph type | Finds | Time | Data structure |
|---|---|---|---|---|
| BFS | Unweighted | Shortest path by edge count | O(V + E) | Queue |
| DFS | Any | Reachability, cycles, ordering | O(V + E) | Stack / recursion |
| Dijkstra | Weighted, no negative edges | Shortest path by total weight | O((V + E) log V) | Priority queue (binary heap) |

Prof. Rao's rule from your note: no weights, use BFS; weights with none negative, use Dijkstra; negative weights, use Bellman-Ford. [S1]

Not in your notes. From general knowledge: Bellman-Ford is the algorithm for graphs with negative weights and is not covered in the note beyond that rule.

## c7-fin-three-with-examples

> Explain present value, future value and annuities, with a worked numerical example of each.

Present value (PV) and future value (FV) convert money across time using interest, and an annuity is a stream of equal payments. Your note gives the FV and PV formulas, and the annuity part comes from general knowledge.

## Future value and present value

Money today is worth more than the same money later, because it can earn interest [S1]. **Future value** is what a sum grows to at rate $r$ after $n$ periods, and **present value** is what a future sum is worth today [S1].

$$FV = PV(1 + r)^n \qquad PV = \frac{FV}{(1 + r)^n}$$ [S1]

**Worked example (r = 5%, n = 3):**

- FV of $1{,}000 today: $1000 \times 1.05^3 = 1{,}157.63$
- PV of $1{,}000 received in 3 years: $1000 / 1.05^3 = 863.84$

## Annuities

Not in your notes. From general knowledge: an **annuity** is a series of equal payments $PMT$ at regular intervals. For payments at the end of each period, the formulas are:

$$PV_{ann} = PMT \times \frac{1 - (1 + r)^{-n}}{r} \qquad FV_{ann} = PMT \times \frac{(1 + r)^n - 1}{r}$$

**Worked example (PMT = 1,000, r = 5%, n = 3):**

- PV: $1000 \times \frac{1 - 1.05^{-3}}{0.05} = 1000 \times 2.7232 = 2{,}723.25$
- FV: $1000 \times \frac{1.05^3 - 1}{0.05} = 1000 \times 3.1525 = 3{,}152.50$

A common mistake is mixing up the rate and the period: $r$ must match the period length, so an annual rate cannot be used with quarterly periods without adjusting it.

## c8-ent-connect

> What are an MVP, a pivot and validated learning? Give an example of each and explain how they connect.

An **MVP** is the smallest version of a product you can put in front of real customers to test a hypothesis, a **pivot** is a structured change to one part of your strategy based on what you learned, and **validated learning** is the evidence from that test. Together they run through the Build → Measure → Learn loop .

### MVP

A minimum viable product is the smallest thing you can put in front of real customers to test a hypothesis and learn . It is not a half-built product.

Not in your notes. From general knowledge: a founder who wants to sell a meal-planning app could first test demand with a one-page sign-up form and recipes sent by email, before writing any app code.

### Pivot

A pivot is a structured change of one part of the strategy (customer, problem or channel) based on what you learned .

Not in your notes. From general knowledge: a team targets students, finds they rarely pay, and pivots to small cafés as customers.

### Validated learning

Not in your notes. From general knowledge: validated learning is evidence about what customers actually do, gained by testing a hypothesis rather than assuming. It is what the Measure and Learn steps of the loop produce.

### How they connect

- The MVP is the test you run.
- Validated learning is what the test tells you.
- If the learning shows the hypothesis is wrong, you pivot; if it supports the hypothesis, you keep going and test the next riskiest assumption.
