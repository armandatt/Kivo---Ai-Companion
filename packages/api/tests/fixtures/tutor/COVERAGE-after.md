# Tutor coverage · after

Run 2026-12-08T08:05:57.633Z · Claude (provider default model) · real tutor code, test database.

| Case | Sent (message / passage / note chars, model saw) | Result | Parts answered | Words | Tokens in → out | Cost |
|---|---|---|---|---|---|---|
| c1-os-three-and-compare | 60 / 0 / 1467 (saw 1467) | answered | 4/4 | 437 | 2947 → 2067 | $0.0013 |
| c2-cn-four-parts | 97 / 0 / 522 (saw 522) | answered | 4/4 | 404 | 2593 → 2432 | $0.0015 |
| c3-long-passage | 21 / 6005 / 29446 (saw 29446) | answered | 5/5 | 536 | 14599 → 3559 | $0.0032 |
| c4-whole-note | 100 / 0 / 29446 (saw 29446) | answered | 10/10 | 876 | 12536 → 4174 | $0.0033 |
| c5-long-question | 728 / 0 / 570 (saw 570) | answered | 6/6 | 829 | 2821 → 3622 | $0.0021 |
| c6-dsa-three-with-complexity | 103 / 0 / 642 (saw 642) | answered | 5/5 | 500 | 2674 → 1970 | $0.0013 |
| c7-fin-three-with-examples | 91 / 0 / 294 (saw 294) | answered | 4/4 | 312 | 2491 → 1945 | $0.0012 |
| c8-ent-connect | 102 / 0 / 524 (saw 524) | answered | 4/4 | 416 | 2568 → 1585 | $0.0010 |

**Coverage: 42/42 parts (100%).**

## c1-os-three-and-compare

> Explain deadlock, starvation and livelock, and compare them.

Deadlock, starvation and livelock are three ways a system can fail to make progress. In a **deadlock** processes are stuck waiting on each other, in **starvation** one process waits forever while others run, and in a **livelock** processes keep acting but never get anywhere.

### Deadlock

A **deadlock** is when a set of processes are all blocked, each waiting for a resource held by another process in the set [S1: b2]. Each process holds something the next one needs, so none can continue.

The classic conditions (Coffman) must all hold at once [S1: b4]:

1. Mutual exclusion: a resource is held by one process at a time.
2. Hold and wait: a process holds one resource while waiting for another.
3. No preemption: a resource can't be taken away, only released.
4. Circular wait: P1 waits for P2, P2 for P3, and so on until Pn waits for P1.

For example, P1 holds R1 and waits for R2, while P2 holds R2 and waits for R1. Neither can ever proceed.

### Starvation

Not in your notes. From general knowledge: **starvation** (also called indefinite postponement) is when a ready process never gets the CPU or resource it needs, because the scheduler keeps choosing other processes. The system as a whole keeps working, but that one process makes no progress. A common cause is strict priority scheduling, where low-priority work is always passed over. It is usually fixed with **aging**, where a waiting process's priority rises the longer it waits.

### Livelock

Not in your notes. From general knowledge: a **livelock** is when processes are not blocked. They keep running and changing state in response to each other, but no useful work gets done. Two people repeatedly stepping aside in a corridor, always blocking the same way, is the usual picture. It is often broken by adding randomised back-off, so the processes stop reacting in lockstep.

### Comparison of the three

| | Deadlock | Starvation | Livelock |
|---|---|---|---|
| Are the processes blocked? | Yes, all of them in the set | Only the starved process | No, they keep running |
| Is the system making progress? | No, for the processes involved | Yes, other processes progress | No |
| Typical cause | Circular wait on resources | Scheduler always skips the process | Processes keep reacting to each other |
| Usual fix | Prevention, avoidance, or detection and recovery | Aging | Randomised back-off |

Use deadlock when everything has stopped waiting on a cycle, starvation when one process is repeatedly passed over, and livelock when things are busy but going nowhere.

## c2-cn-four-parts

> Explain TCP's three-way handshake, flow control and congestion control, and compare TCP with UDP.

TCP sets up a connection with a three-way handshake, then limits how fast data is sent using flow control (protecting the receiver) and congestion control (protecting the network). UDP skips all of this, which makes it faster but unreliable.

### Three-way handshake

The **three-way handshake** is how a TCP connection is opened before any data is sent. Your notes name its three messages: SYN, SYN-ACK and ACK .

1. The client sends a SYN segment, proposing an initial sequence number.
2. The server replies with SYN-ACK, acknowledging the client's sequence number and proposing its own.
3. The client sends an ACK, acknowledging the server's sequence number. The connection is now established and data can flow.

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Server
    C->>S: SYN (seq = x)
    S->>C: SYN-ACK (seq = y, ack = x+1)
    C->>S: ACK (ack = y+1)
```

The three steps let both sides confirm that the other can send and receive, and agree on starting sequence numbers.

### Flow control

Not in your notes. From general knowledge: **flow control** stops a fast sender from overwhelming a slow receiver. Your notes only mention the **receiver window** . The receiver advertises how much free buffer space it has in each ACK. The sender then keeps its unacknowledged data within that window. If the window shrinks to zero, the sender pauses until the receiver has room again.

### Congestion control

Congestion control protects the network itself. Your notes describe two phases :

- **Slow start:** $cwnd$ doubles every RTT until it reaches $ssthresh$.
- **Congestion avoidance:** $cwnd$ grows by 1 MSS per RTT.
- **On loss:** $ssthresh = cwnd/2$.

Worked example: suppose $ssthresh = 8$ MSS and $cwnd$ starts at 1 MSS. Slow start gives 1, 2, 4, 8 over four RTTs. Congestion avoidance then gives 9, 10, and so on. If loss happens at $cwnd = 10$, then $ssthresh = 5$.

### TCP vs UDP

| Feature | TCP | UDP |
|---|---|---|
| Connection | Connection-oriented (handshake first) | Connectionless |
| Reliability | Reliable, in-order delivery | No reliability or ordering |
| Flow and congestion control | Yes | No |
| Header | Larger than UDP's header | 8 bytes |
| Typical uses | Web pages, email, file transfer | DNS, video calls, games |

Use TCP when every byte must arrive correctly and in order. Use UDP when speed matters more than reliability.

## c3-long-passage

> Explain this passage.

The passage covers two units: **normalization** (Unit 4), which removes redundancy by splitting tables into well-designed normal forms, and **transactions and ACID** (Unit 5), which ensures database work is reliable and correctly ordered. Each unit's note repeats the same content across nine lectures (4.1 to 4.9 and 5.1 to 5.9), so the explanation below covers each topic once.

### Unit 4: Normalization

**Normalization** organises a table so that each fact is stored once, which avoids update, insert and delete anomalies. Your note lists four normal forms [S1]:

- **1NF:** every attribute holds atomic (single) values, with no lists or repeating groups. Not in your notes. From general knowledge: a phone column holding '98, 97' breaks 1NF.
- **2NF:** no **partial dependency**, meaning no non-key attribute depends on only part of a composite key [S1].
- **3NF:** no **transitive dependency**, meaning a non-key attribute must not depend on another non-key attribute [S1].
- **BCNF:** every determinant is a candidate key [S1]. It is a stricter form of 3NF.

A **decomposition** splits a table into smaller tables, and it must be **lossless**: joining the pieces must give back exactly the original data [S1].

Worked example (general knowledge, to illustrate 3NF):

Student(StudentID, DeptID, DeptName) with the rule DeptID → DeptName. DeptName depends on StudentID only through DeptID, so it is a transitive dependency. Decompose into Student(StudentID, DeptID) and Dept(DeptID, DeptName). Joining on DeptID recovers the original table, so the decomposition is lossless.

The note also says the professor stressed a slide in each lecture (slide 3 in 4.1, up to slide 11 in 4.9). For each one, your task is to revise the definition, draw the diagram from the slide, and practise one previous-year question.

### Unit 5: Transactions and ACID

**ACID** is the set of four properties that a transaction must satisfy [S1]:

- **Atomicity:** all of the transaction happens, or none of it does.
- **Consistency:** the database moves from one valid state to another.
- **Isolation:** concurrent transactions do not interfere with each other.
- **Durability:** committed work survives a crash.

The key idea in this unit is **serializability**. A **schedule** (an interleaving of transactions) is serializable when it is equivalent to some serial schedule, meaning one where transactions run one after another [S1]. **Conflict serializability** is checked with a **precedence graph** [S1].

How to build a precedence graph (general knowledge):

1. Draw one node for each transaction.
2. Add an edge Ti → Tj when an operation of Ti on some item comes before a conflicting operation of Tj on the same item. Two operations conflict when they are from different transactions, touch the same item, and at least one is a write.
3. If the graph has no cycle, the schedule is conflict serializable, and a topological order of the nodes gives an equivalent serial schedule.

Worked example (general knowledge): the schedule r1(A), w2(A), w1(A). r1(A) comes before w2(A), so there is an edge T1 → T2. w2(A) comes before w1(A), so there is an edge T2 → T1. The graph has a cycle, so the schedule is not conflict serializable.

As in Unit 4, each lecture asks you to revise the definition, draw the diagram from the slide, and practise one previous-year question.

## c4-whole-note

> Make notes on this whole note: every unit, in order, so I can study from them instead of the slides.

Your note has ten units, and each unit's lectures repeat the same summary line (Lectures x.1 to x.9), so the notes below cover each unit once, in order. Each unit lists the core ideas from your note [S1], with a short example and the point to remember.

### Unit 1: ER model

**Entity-relationship (ER) modelling** describes the data a database holds as entities, attributes and relationships [S1]. An **entity** is a thing you store, an **attribute** describes it, and a **relationship** links entities.

- **Cardinality** says how many instances take part: 1:1, 1:N or M:N [S1].
- **Participation** says whether every instance must take part (**total**) or not (**partial**) [S1].
- A **weak entity** depends on an owner entity through an **identifying relationship** [S1]. Example: an OrderLine is identified by its Order's ID plus a line number.

Remember: draw the diagram from the slide and check cardinality and participation on each line.

### Unit 2: Relational algebra

**Relational algebra** is the set of operators that query relations [S1]. The operators are selection (σ) for filtering rows, projection (π) for keeping columns, join (⋈) for combining relations on a condition, plus union, difference and rename [S1].

- Example: π_name(σ_dept='CS'(Student)) first keeps CS students, then keeps only their names.
- A query is a **tree** of these operators, and the leaves are the relations [S1].

Remember: read a query tree from the bottom up.

### Unit 3: SQL joins

A **join** combines rows from two tables. Your note lists these types [S1]:

- **INNER JOIN** keeps only matching rows [S1].
- **LEFT** and **RIGHT OUTER JOIN** keep all unmatched rows from one side, filling the other side with NULL [S1].
- **FULL OUTER JOIN** keeps unmatched rows from both sides [S1].
- A **self join** joins a table to itself [S1]. Example: joining Employee to Employee to find each employee's manager.

Common exam point: a LEFT JOIN with a WHERE condition on the right table can behave like an INNER JOIN.

### Unit 4: Normalization

**Normalization** removes redundancy by decomposing tables. The normal forms in your note [S1]:

- **1NF**: values are atomic.
- **2NF**: no partial dependency on part of a key.
- **3NF**: no transitive dependency.
- **BCNF**: every determinant is a candidate key [S1].

Example: in Enrol(StudentID, CourseID, StudentName, Grade), StudentName depends on StudentID alone, a partial dependency that breaks 2NF.

Your note also says that a decomposition must be **lossless** [S1]. You can check this by joining the parts back and getting the original table.

### Unit 5: Transactions and ACID

A **transaction** must have the **ACID** properties: Atomicity, Consistency, Isolation and Durability [S1].

A **schedule** is **serializable** when it is equivalent to some serial schedule [S1]. **Conflict serializability** is checked with a **precedence graph** [S1]:

1. Draw a node for each transaction.
2. Add an edge Ti to Tj when an operation of Ti conflicts with a later operation of Tj on the same item.
3. If the graph has no cycle, the schedule is conflict serializable.

Remember: a cycle in the graph means the schedule is not serializable.

### Unit 6: Concurrency control

**Two-phase locking (2PL)** has a growing phase, where locks are acquired, then a shrinking phase, where locks are released [S1]. **Strict 2PL** holds exclusive locks until commit [S1].

Deadlocks are handled with timestamps [S1]:

- **Wait-die**: an older transaction waits for a younger one; a younger one dies (is rolled back) instead of waiting for an older one.
- **Wound-wound**: an older transaction wounds (forces a rollback of) a younger one; a younger one waits.

Remember: wait-die and wound-wait decide who waits and who restarts, using the transaction timestamps.

### Unit 7: Indexing and B+ trees

A **B+ tree** keeps keys sorted in balanced nodes. All records sit at the **leaves**, and the leaves are linked for **range scans** [S1].

- A **hash index** is fast for equality lookups but cannot answer range queries [S1].
- Example: WHERE age BETWEEN 20 AND 30 suits a B+ tree, because the leaves are linked in order.

Remember: B+ tree for ranges and sorted access, hash for exact matches.

### Unit 8: Query optimization

The **query optimizer** rewrites the algebra tree, for example by pushing selections down [S1]. It estimates the **cost** of each plan from statistics, then chooses the join order and the **join algorithm** [S1]:

- **Nested loop join**
- **Sort-merge join**
- **Hash join** [S1]

Remember: pushing selections down reduces the number of rows before the expensive joins.

### Unit 9: Recovery and logging

**Write-ahead logging (WAL)** means the log record reaches disk before the data page it describes [S1].

**ARIES** recovers in three passes [S1]:

1. **Analysis**: find what was active at the crash.
2. **Redo**: reapply the changes that were lost.
3. **Undo**: roll back the transactions that did not commit.

**Checkpoints** bound recovery time [S1], because recovery starts from the last checkpoint rather than the start of the log.

### Unit 10: NoSQL databases

NoSQL stores come in four kinds: **key-value**, **document**, **column-family** and **graph** [S1]. They trade strict consistency for scale [S1].

The **CAP theorem** says that under a network partition a system must choose between **consistency** and **availability** [S1].

Remember: CAP applies only when a partition happens; without one, a system can offer both.

## c5-long-question

> I have my DL viva tomorrow and need all of these answered properly: …

Your note covers neurons, backpropagation, gradient descent and vanishing gradients [S1], so parts 3, 4 and 6 are mostly grounded in it. Parts 1, 2 and 5 go beyond your notes, and I have marked them.

### 1. Perceptron and its limits

A **perceptron** is a single neuron that computes a weighted sum of its inputs plus a bias and then applies a step activation. It can only learn linearly separable functions, so it cannot learn XOR.

A neuron computes $z = w\cdot x + b$ and then an activation $a = f(z)$ [S1]. For a perceptron, $f$ is a step function: output 1 if $z \ge 0$, else 0. The decision boundary $w\cdot x + b = 0$ is a straight line (or hyperplane). XOR needs at least two lines to separate its classes, which one neuron cannot draw.

Viva line: one perceptron is a linear classifier, so it fails on XOR, and stacking layers with non-linear activations fixes this.

### 2. Non-linear activations: sigmoid, tanh, ReLU

Non-linear activations let a network learn curved decision boundaries. Without them, any stack of layers collapses into one linear map.

| Function | Formula | Output range | Derivative (max) |
|---|---|---|---|
| Sigmoid | $\sigma(z)=\frac{1}{1+e^{-z}}$ | (0, 1) | $\sigma(1-\sigma)$, max 0.25 |
| tanh | $\tanh z$ | (−1, 1) | $1-\tanh^2 z$, max 1 |
| ReLU | $\max(0,z)$ | [0, ∞) | 1 for $z>0$, else 0 |

Sigmoid and tanh saturate at both ends, so their gradients are small. ReLU is cheap and does not saturate for positive inputs. Viva line: use ReLU for hidden layers by default; sigmoid is used for binary outputs.

### 3. Backpropagation with the chain rule

**Backpropagation** applies the chain rule backwards through the network to get $\frac{\partial L}{\partial w}$ for every weight. Your note says: compute the loss, then get $\partial L/\partial w$ for each layer from the output backwards [S1].

Steps:

1. Forward pass: compute $z = wx + b$ and $a = f(z)$ at each layer, then the loss $L$.
2. Output gradient: $\frac{\partial L}{\partial a}$ at the output.
3. Chain rule for one weight: $\frac{\partial L}{\partial w} = \frac{\partial L}{\partial a}\cdot\frac{\partial a}{\partial z}\cdot\frac{\partial z}{\partial w}$, where $\frac{\partial z}{\partial w} = x$.
4. Pass the error back: $\frac{\partial L}{\partial a_{\text{prev}}}$ is computed from the layer above, then reused for the layer below.
5. Update each weight with gradient descent [S1]: $w \leftarrow w - \eta\frac{\partial L}{\partial w}$.

Viva line: backprop is just the chain rule with the intermediate results cached from the forward pass.

### 4. Vanishing gradient problem and how ReLU helps

The **vanishing gradient problem** is when gradients shrink towards zero as they travel back through many layers, so early layers barely learn. The cause is that sigmoid and tanh derivatives are below 1 [S1].

By the chain rule, the gradient at an early layer is a product of one derivative per layer. If each factor is at most 0.25 (sigmoid), the product is at most $0.25^n$ after $n$ layers, which is tiny. Your note says ReLU, good initialisation (He/Xavier), batch norm and residual connections help [S1].

ReLU's derivative is exactly 1 for positive inputs, so the product does not shrink on active paths. Viva line: ReLU keeps the gradient at 1 on active units, which reduces vanishing, though it can cause dying units.

### 5. Overfitting, dropout and L2 regularisation

Not in your notes. From general knowledge: **overfitting** means the model fits training data, including noise, and generalises poorly to new data. Regularisation adds constraints to reduce this.

- **Dropout**: during training, each unit is kept with probability $p$ and otherwise set to zero for that step. This stops units relying on each other, acting like averaging many thinned networks. At test time, all units are used, with activations scaled by $p$ (or scaled up during training, the inverted form).
- **L2 regularisation** (weight decay): add a penalty to the loss, $L' = L + \frac{\lambda}{2}\sum w^2$. The gradient becomes $\frac{\partial L'}{\partial w} = \frac{\partial L}{\partial w} + \lambda w$, so each update shrinks weights towards zero.

Viva line: dropout reduces co-adaptation of units, L2 keeps weights small and smooth, and both trade a little training fit for better generalisation.

### 6. Batch, mini-batch and stochastic gradient descent

All three use the update $w \leftarrow w - \eta\frac{\partial L}{\partial w}$ with learning rate $\eta$ [S1]. They differ only in how many examples are used to estimate the gradient.

| Variant | Examples per update | Gradient estimate | Typical use |
|---|---|---|---|
| Batch GD | whole dataset | exact | small datasets, convex problems |
| Mini-batch GD | $B$ samples (often 32 to 256) | noisy but efficient | standard for deep learning |
| SGD | 1 sample | very noisy | online learning, very large data |

Mini-batch gives vectorised speed on GPUs while keeping some noise that helps escape poor minima. Viva line: in practice, "SGD" usually means mini-batch SGD.

## c6-dsa-three-with-complexity

> Explain BFS, DFS and Dijkstra's algorithm, give the time complexity of each, and say when to use which.

BFS and DFS are both graph traversals that visit every reachable vertex in $O(V + E)$ time. Dijkstra's algorithm finds shortest paths in a weighted graph, in $O((V + E)\log V)$ time with a binary heap, but only when no edge weight is negative. Your rule of thumb is: no weights, use BFS; non-negative weights, use Dijkstra; negative weights, use Bellman-Ford [S1].

### BFS (Breadth-First Search)

**BFS** explores a graph level by level. It starts at a source vertex, visits all its neighbours, then their neighbours, and so on. It uses a **queue** (first in, first out) to decide the order [S1].

Intuition: think of ripples spreading out from a stone in a pond. Each ring is one level, the number of edges from the start.

- **Time complexity:** $O(V + E)$, since each vertex is enqueued once and each edge is checked once [S1].
- **Space:** $O(V)$ for the queue and visited set.
- **When to use it:** finding the shortest path in an unweighted graph, because the first time BFS reaches a vertex it has used the fewest edges [S1].

### DFS (Depth-First Search)

**DFS** goes as deep as possible along one branch before backtracking to try another. It uses a **stack**, either an explicit one or the call stack through recursion [S1].

Intuition: explore a maze by always following the current corridor until it dead-ends, then step back to the last junction.

- **Time complexity:** $O(V + E)$, the same reasoning as BFS [S1].
- **Space:** $O(V)$ in the worst case, for the stack.
- **When to use it:** cycle detection, topological sort and finding connected components [S1].

### Dijkstra's algorithm

**Dijkstra's algorithm** finds the shortest distance from one source to every other vertex in a graph with non-negative weights. It is **greedy**: it repeatedly picks the unvisited vertex with the smallest known distance, then **relaxes** its edges, meaning it updates a neighbour's distance if going through this vertex is shorter [S1].

Intuition: it always settles the nearest unsettled vertex, which is safe because no later path can be shorter when all weights are non-negative.

- **Time complexity:** $O((V + E)\log V)$ with a binary heap for picking the minimum [S1].
- **Limitation:** it fails with negative edge weights, because a settled vertex might later be improved by a negative edge [S1].
- **When to use it:** shortest paths in a weighted graph with no negative edges, such as road networks [S1].

### Comparison and choosing

| Algorithm | Data structure | Time complexity | Use when |
|---|---|---|---|
| BFS | Queue | $O(V + E)$ | Unweighted shortest path, level-order traversal |
| DFS | Stack or recursion | $O(V + E)$ | Cycles, topological sort, connected components |
| Dijkstra | Min-heap (priority queue) | $O((V + E)\log V)$ | Weighted shortest path, no negative weights |

Use BFS when all edges count equally, DFS when you need the structure of the graph rather than distances, and Dijkstra when edges have different non-negative costs.

## c7-fin-three-with-examples

> Explain present value, future value and annuities, with a worked numerical example of each.

Present value and future value describe the same idea from two directions: money today is worth more than the same money later, because it can earn interest [S1]. An annuity is a stream of equal payments at regular intervals, and its value is the sum of the values of its individual payments.

### Future value (FV)

**Future value** is what a sum today grows to after earning interest at rate $r$ for $n$ periods. The formula is $FV = PV(1 + r)^n$ [S1].

Example: invest $1000 at 5% a year for 3 years.

$$FV = 1000(1.05)^3 = 1000 \times 1.157625 = 1157.63$$

**Answer: FV = 1157.63**

### Present value (PV)

**Present value** is the value today of a sum received in the future. You discount the future sum by $(1 + r)^n$, using $PV = \frac{FV}{(1 + r)^n}$ [S1]. Present value is the inverse of future value.

Example: a payment of $1000 due in 3 years, discounted at 5%.

$$PV = \frac{1000}{(1.05)^3} = \frac{1000}{1.157625} = 863.84$$

**Answer: PV = 863.84**

### Annuities

Not in your notes. From general knowledge: an **annuity** is a series of equal payments $PMT$ at the end of each period for $n$ periods. Its present value is the sum of the present values of the payments, which gives a closed form:

$$PV = PMT \times \frac{1 - (1 + r)^{-n}}{r}$$

Its future value is:

$$FV = PMT \times \frac{(1 + r)^n - 1}{r}$$

Example: payments of $100 at the end of each year for 3 years, at 5%.

$$PV = 100 \times \frac{1 - 1.05^{-3}}{0.05} = 100 \times 2.72325 = 272.33$$

$$FV = 100 \times \frac{1.05^{3} - 1}{0.05} = 100 \times 3.1525 = 315.25$$

**Answer: PV = 272.33 and FV = 315.25**

The FV of the annuity is larger than its PV, as expected, because each payment earns interest for some years before the end of the term.

## c8-ent-connect

> What are an MVP, a pivot and validated learning? Give an example of each and explain how they connect.

An **MVP** (minimum viable product) is the smallest thing you can put in front of real customers to test a hypothesis and learn [S1]. A **pivot** is a structured change to one part of your strategy based on what you learned [S1]. **Validated learning** is the evidence you gather from those tests about whether your assumptions are true.

### MVP: definition and example

An MVP is not a half-built product. It is the least you need to build to test your riskiest assumption, such as whether customers want the product at all [S1]. It sits in the Build → Measure → Learn loop, where you build it, measure how people respond, and learn from the result [S1].

Example (my own illustration): before building a scheduling app, you create a one-page landing page describing it, with a "Sign up for early access" button. If people sign up, you have a cheap signal of demand. The page is the MVP, and no app code exists yet.

### Pivot: definition and example

A pivot changes one element of the strategy: the customer, the problem, or the channel [S1]. It is a deliberate change of direction, not a random switch, and it follows from evidence you collected [S1].

Example (my own illustration): a team builds a tool for freelance designers, but the MVP shows that small agencies use it far more. They pivot the customer segment to agencies and keep the same core product.

### Validated learning: definition and example

Not in your notes. From general knowledge: validated learning is the insight you gain from a measured experiment that confirms or refutes a hypothesis, which is the main output of the Build → Measure → Learn loop. It is different from opinion or intuition, because it rests on data from real customers.

Example (my own illustration): your landing page gets 500 visitors and 40 sign-ups, an 8% conversion rate. You have validated that some demand exists. If only 5 sign up, you have learned that the hypothesis is weak, and that is also valuable.

### How the three connect

The MVP is the experiment, validated learning is what the experiment tells you, and the pivot is the decision that follows [S1]. You run the loop again with a new MVP after each pivot, so each cycle tests a sharper assumption. Start with the riskiest assumption first, because that is the one whose failure would cost you most [S1].

**Summary:** MVP → measure → validated learning → keep going or pivot.
