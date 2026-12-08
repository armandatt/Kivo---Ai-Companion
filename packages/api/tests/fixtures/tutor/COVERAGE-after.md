# Tutor coverage · after

Run 2026-12-08T07:56:27.278Z · Claude (provider default model) · real tutor code, test database.

| Case | Sent (message / passage / note chars, model saw) | Result | Parts answered | Words | Tokens in → out | Cost |
|---|---|---|---|---|---|---|
| c1-os-three-and-compare | 60 / 0 / 1467 (saw 1467) | answered | 4/4 | 396 | 2889 → 1785 | $0.0012 |
| c2-cn-four-parts | 97 / 0 / 522 (saw 522) | answered | 4/4 | 409 | 2535 → 2614 | $0.0016 |
| c3-long-passage | 21 / 6005 / 29446 (saw 29446) | answered | 5/5 | 409 | 14541 → 3057 | $0.0030 |
| c4-whole-note | 100 / 0 / 29446 (saw 29446) | answered | 10/10 | 626 | 12478 → 4169 | $0.0033 |
| c5-long-question | 728 / 0 / 570 (saw 570) | answered | 6/6 | 853 | 2763 → 4286 | $0.0024 |
| c6-dsa-three-with-complexity | 103 / 0 / 642 (saw 642) | answered | 5/5 | 262 | 2616 → 874 | $0.0007 |
| c7-fin-three-with-examples | 91 / 0 / 294 (saw 294) | answered | 4/4 | 304 | 2433 → 2607 | $0.0015 |
| c8-ent-connect | 102 / 0 / 524 (saw 524) | answered | 4/4 | 283 | 2510 → 1149 | $0.0008 |

**Coverage: 42/42 parts (100%).**

## c1-os-three-and-compare

> Explain deadlock, starvation and livelock, and compare them.

Deadlock is a state where processes are all blocked and none can proceed. Starvation means a process is ready but is repeatedly denied resources. Livelock means processes keep running and changing state but make no progress.

### Deadlock

A **deadlock** is when a set of processes are all blocked, each waiting for a resource held by another process in the set [S1]. Four conditions must hold at once, known as the **Coffman conditions** [S1]:

- **Mutual exclusion:** a resource is held by one process at a time [S1].
- **Hold and wait:** a process holds one resource while waiting for another [S1].
- **No preemption:** a resource can't be taken away, only released [S1].
- **Circular wait:** P1 waits for P2, P2 for P3, and so on until Pn waits for P1 [S1].

Prof. Iyer's mnemonic for these is "My Hostel Never Closes" [S1]. Breaking any one condition prevents deadlock, for example by ordering resources to stop circular wait [S1].

### Starvation

Not in your notes. From general knowledge: **starvation** happens when a process is ready to run but keeps being passed over, because other processes are always chosen first. For example, under priority scheduling, a low-priority process may never run if higher-priority processes keep arriving. The usual fix is **aging**, which gradually raises the priority of a waiting process.

### Livelock

Not in your notes. From general knowledge: **livelock** happens when processes are not blocked. They keep running and reacting to each other, but no one makes progress. A common picture is two people in a corridor who keep stepping aside in the same direction. A typical fix is to add a random back-off so the processes stop mirroring each other.

### Comparison of the three

| Aspect | Deadlock | Starvation | Livelock |
|---|---|---|---|
| Are processes blocked? | Yes, all of them | Only the starved one waits | No, they keep running |
| Is progress made? | None | Others progress, this one doesn't | None |
| Core cause | Circular wait on resources | Unfair selection, such as priority | Processes react to each other endlessly |
| Typical fix | Break a Coffman condition | Aging | Random back-off |

Use **deadlock** when the whole system is stuck on resources, **starvation** when one process is unfairly left out, and **livelock** when processes are busy but going nowhere.

## c2-cn-four-parts

> Explain TCP's three-way handshake, flow control and congestion control, and compare TCP with UDP.

TCP sets up a connection with three messages: SYN, SYN-ACK and ACK . Flow control stops a fast sender from overwhelming a slow receiver, and congestion control stops the network from being overloaded.

### Three-way handshake

The **three-way handshake** is how TCP opens a connection before any data is sent .

1. The client sends a **SYN** segment with its starting sequence number.
2. The server replies with a **SYN-ACK**, acknowledging the client's SYN and sending its own SYN.
3. The client sends an **ACK** acknowledging the server's SYN. The connection is now established and data can flow.

```
Client                Server
  |-------- SYN -------->|
  |<----- SYN-ACK -------|
  |--------- ACK ------->|
  |====== data ==========|
```

The handshake is what makes TCP **connection-oriented**: both ends agree on the connection before they exchange data .

### Flow control

Not in your notes. From general knowledge: **flow control** matches the sender's speed to the receiver's ability to process data. Your note names the mechanism as the **receiver window** . The receiver advertises how many bytes it has free in its buffer, and the sender never keeps more unacknowledged data in flight than that window allows. As the application reads data, the window reopens.

*Common mix-up:* flow control protects the receiver. Congestion control protects the network.

### Congestion control

Your note describes two phases, controlled by the congestion window **cwnd** .

- **Slow start:** cwnd doubles every RTT until it reaches **ssthresh**.
- **Congestion avoidance:** after ssthresh, cwnd grows by 1 MSS every RTT.
- **On loss:** ssthresh becomes cwnd/2 .

For example, with ssthresh = 16 MSS, cwnd goes 1, 2, 4, 8, 16 during slow start, then 17, 18, 19 during congestion avoidance. If a loss happens at cwnd = 19, ssthresh becomes 9 and growth continues from there. Your note does not say what cwnd is reset to after a loss, so check your course material for that detail.

### TCP vs UDP comparison

| Feature | TCP | UDP |
|---|---|---|
| Connection | Connection-oriented, with a three-way handshake | Connectionless |
| Reliability | Reliable delivery | No reliability |
| Ordering | In-order delivery | No ordering |
| Flow and congestion control | Yes | No |
| Header | Larger | 8 bytes |
| Typical use | Web pages, email, file transfer | DNS, video calls, games |

Use TCP when every byte must arrive in order, and UDP when speed matters more than reliability.

## c3-long-passage

> Explain this passage.

The passage covers two topics: **normalization**, which splits tables into normal forms to remove redundancy, and **transactions**, which group operations so they stay reliable. Every lecture line repeats the same content, so you only need to learn each idea once.

### Unit 4: Normalization

Not in your notes. From general knowledge: normalization restructures tables so that each fact is stored once. Your note lists the normal forms as: 1NF means atomic values, 2NF means no partial dependency on part of a key, 3NF means no transitive dependency, and BCNF means every determinant is a candidate key .

- **1NF**: every cell holds a single atomic value.
- **2NF**: no non-key attribute depends on part of a composite key.
- **3NF**: no non-key attribute depends on another non-key attribute.
- **BCNF**: every determinant is a candidate key. It is stricter than 3NF.
- **Lossless decomposition**: splitting a table must let a join rebuild the original rows exactly, with no spurious rows.

Example: Enrolment(StudentID, CourseID, StudentName, Grade) has the key (StudentID, CourseID). StudentName depends only on StudentID, which is a partial dependency that breaks 2NF. Split it into Student(StudentID, StudentName) and Enrolment(StudentID, CourseID, Grade). Joining on StudentID restores the original rows.

### Unit 5: Transactions and ACID

Not in your notes. From general knowledge: a transaction must keep the database correct even when many users work at once. Your note names the four ACID properties and says a schedule is serializable when it is equivalent to some serial schedule. It also says conflict serializability is checked with a precedence graph .

- **Atomicity**: all of the transaction happens or none of it does.
- **Consistency**: the database moves from one valid state to another.
- **Isolation**: concurrent transactions do not see each other's partial work.
- **Durability**: committed changes survive a crash.

To test conflict serializability, draw one node per transaction. Add an edge Ti to Tj when an operation of Ti conflicts with a later operation of Tj on the same item, meaning at least one of them is a write. If the graph has no cycle, the schedule is conflict serializable.

Example: in the schedule R1(A), W2(A), W1(A), the edge T1 to T2 comes from R1 before W2. The edge T2 to T1 comes from W2 before W1. That cycle means the schedule is not conflict serializable.

**Common mistake:** serializable does not mean the transactions ran in a fixed order. It only means the result matches some serial order.

## c4-whole-note

> Make notes on this whole note: every unit, in order, so I can study from them instead of the slides.

Your note has ten units. Each unit's lectures (1.1 to 1.9, and so on) repeat the same summary, so these notes give one set of study points per unit, in order. [S1]

### Unit 1: ER model

- **Entity, attribute, relationship**: the basic building blocks of an ER diagram. [S1]
- **Cardinality** (1:1, 1:N, M:N): how many instances on each side can be linked. [S1]
- **Participation**: **total** means every instance must take part; **partial** means it need not. [S1]
- **Weak entity**: depends on an owner entity through an **identifying relationship**. [S1]

Study task: revise the definitions, draw the diagram from the slide, and do one previous-year question. [S1]

### Unit 2: Relational algebra

- **Selection (σ)** filters rows. [S1]
- **Projection (π)** keeps columns. [S1]
- **Join (⋈)** combines relations on a condition. [S1]
- **Union, difference and rename** complete the basic set of operators. [S1]
- A query is a **tree** of these operators, with relations at the leaves. [S1]

### Unit 3: SQL joins

- **INNER JOIN** keeps only matching rows. [S1]
- **LEFT** and **RIGHT OUTER JOIN** keep all rows from one side, with NULLs where there is no match. [S1]
- **FULL OUTER JOIN** keeps both sides, with NULLs for unmatched rows. [S1]
- A **self join** joins a table to itself, usually with aliases. [S1]

### Unit 4: Normalization

- **1NF**: every value is atomic. [S1]
- **2NF**: no partial dependency on part of a candidate key. [S1]
- **3NF**: no transitive dependency. [S1]
- **BCNF**: every determinant is a candidate key. [S1]
- Decomposition must be **lossless**, so the original data can be rebuilt by joining the parts. [S1]

### Unit 5: Transactions and ACID

- **ACID** stands for Atomicity, Consistency, Isolation and Durability. [S1]
- Not in your notes. From general knowledge: atomicity means a transaction completes fully or not at all, and durability means committed changes survive a crash.
- A **serializable** schedule is equivalent to some serial schedule. [S1]
- **Conflict serializability** is checked with a **precedence graph**: draw an edge Ti to Tj when conflicting operations of Ti come first. The schedule is conflict serializable if the graph has no cycle. [S1]

### Unit 6: Concurrency control

- **Two-phase locking (2PL)**: a growing phase (acquire locks) then a shrinking phase (release locks). [S1]
- **Strict 2PL** holds exclusive locks until commit. [S1]
- **Deadlocks** are handled with **wait-die** or **wound-wait** using timestamps. [S1]
- Not in your notes. From general knowledge: in wait-die an older transaction waits for a younger one, which dies; in wound-wait an older transaction wounds (aborts) a younger one, which waits.

### Unit 7: Indexing and B+ trees

- A **B+ tree** keeps keys sorted in balanced nodes. [S1]
- All records sit at the **leaves**, and the leaves are linked, which makes range scans fast. [S1]
- **Hash indexes** are fast for equality lookups but do not support ranges. [S1]

### Unit 8: Query optimization

- The **optimizer** rewrites the algebra tree, for example by pushing selections down. [S1]
- It **estimates cost** from statistics about the data. [S1]
- It chooses the **join order** and the **join algorithm**: nested loop, sort-merge or hash join. [S1]

### Unit 9: Recovery and logging

- **Write-ahead logging (WAL)**: the log record reaches disk before the data page it describes. [S1]
- **ARIES** recovers in three passes: analysis, redo, undo. [S1]
- **Checkpoints** bound the time recovery takes. [S1]

### Unit 10: NoSQL databases

- Key-value, document, column-family and graph stores trade strict consistency for scale. [S1]
- The **CAP theorem**: under a network partition, a system must choose consistency or availability. [S1]

Tip: for each unit, revise the definitions, draw the diagram from the slide, and practise one previous-year question. [S1]

## c5-long-question

> I have my DL viva tomorrow and need all of these answered properly: …

### 1. Perceptron and its limits

Not in your notes. From general knowledge: a **perceptron** is the simplest neural unit. It computes a weighted sum of its inputs plus a bias, then passes the result through a step function: $\hat{y} = \text{step}(w \cdot x + b)$. Your note defines the same linear part as $z = w \cdot x + b$, the first step of a neuron .

It can only learn **linearly separable** functions, meaning a single straight line (or hyperplane) must separate the two classes. It cannot learn XOR, because no single line separates XOR's outputs.

**Viva line:** A single perceptron is a linear classifier, so it fails on any problem that is not linearly separable, such as XOR. Hidden layers fix this.

### 2. Why non-linear activations; sigmoid vs tanh vs ReLU

Not in your notes. From general knowledge: without a non-linear activation, stacked layers collapse into one linear map, because $W_2(W_1 x) = (W_2 W_1)x$. The activation $a = f(z)$ is what gives the network its expressive power .

| Activation | Formula | Range | Max derivative | Main issue |
|---|---|---|---|---|
| Sigmoid | $\sigma(z)=\frac{1}{1+e^{-z}}$ | (0, 1) | 0.25 | Saturates, not zero-centred |
| tanh | $\frac{e^z-e^{-z}}{e^z+e^{-z}}$ | (-1, 1) | 1 | Still saturates at the ends |
| ReLU | $\max(0, z)$ | [0, ∞) | 1 (for z > 0) | 'Dying ReLU' for z < 0 |

Use ReLU for hidden layers by default. Use sigmoid for a binary output probability.

**Viva line:** Non-linearity stops layers collapsing into one linear map; ReLU is the default hidden activation because it is cheap and has a derivative of 1 for positive inputs.

### 3. Backpropagation with the chain rule

Backpropagation is the chain rule applied backwards through the network: compute the loss, then find $\partial L / \partial w$ for every weight layer, starting from the output .

**Steps:**
1. Forward pass: compute $z = wx + b$, then $a = f(z)$, layer by layer, and the loss $L$.
2. Output gradient: compute $\partial L / \partial a$ at the output.
3. Backward pass: multiply local derivatives along the path to each weight.
4. Update each weight with gradient descent: $w \leftarrow w - \eta \frac{\partial L}{\partial w}$ .

**Derivation for one neuron:**

$$\frac{\partial L}{\partial w}=\frac{\partial L}{\partial a}\cdot\frac{\partial a}{\partial z}\cdot\frac{\partial z}{\partial w}$$

Since $\frac{\partial z}{\partial w} = x$ and $\frac{\partial a}{\partial z} = f'(z)$, this becomes $\frac{\partial L}{\partial w} = \frac{\partial L}{\partial a} f'(z)\, x$.

**Viva line:** Backprop reuses the forward-pass values and multiplies local derivatives backwards, so one backward pass gives every gradient.

### 4. Vanishing gradient problem and how ReLU helps

In a deep network the gradient of an early layer is a product of many layer derivatives. With sigmoid or tanh those derivatives are below 1, so the product shrinks towards zero and early layers barely learn .

$$\frac{\partial L}{\partial w_1}=\frac{\partial L}{\partial a_n}\prod_{k=2}^{n} f'(z_k)\cdot(\dots)$$

If each $f'(z_k) \approx 0.25$ (the sigmoid maximum), ten layers give $0.25^{10} \approx 10^{-6}$.

ReLU helps because its derivative is exactly 1 for $z > 0$, so the product does not shrink on active paths. Your note also lists good initialisation (He/Xavier), batch norm and residual connections as fixes .

**Viva line:** Vanishing gradients come from multiplying many small derivatives; ReLU keeps the derivative at 1 for active units, and residual connections give gradients a direct path.

### 5. Overfitting; dropout and L2 regularisation

Not in your notes. From general knowledge: **overfitting** means the model fits training data (including noise) well but generalises poorly. Signs are low training loss with high validation loss.

- **Dropout:** during training, each unit is set to zero with probability $p$, and the rest are scaled by $\frac{1}{1-p}$ (inverted dropout). This stops units relying on each other, acting like averaging many thinned networks. At test time all units are used.
- **L2 regularisation (weight decay):** add a penalty to the loss, $L' = L + \frac{\lambda}{2}\lVert w \rVert^2$. The update becomes $w \leftarrow (1 - \eta\lambda)\,w - \eta \frac{\partial L}{\partial w}$, which shrinks weights towards zero and keeps the function smoother.

**Viva line:** Dropout adds noise so no unit depends on another; L2 penalises large weights so the model cannot memorise.

### 6. Batch vs mini-batch vs stochastic gradient descent

Not in your notes. From general knowledge: all three use the update $w \leftarrow w - \eta \nabla L$ from your note . They differ in how many examples are used to estimate the gradient.

| Variant | Examples per update | Gradient | Trade-off |
|---|---|---|---|
| Batch GD | Whole dataset $N$ | $\frac{1}{N}\sum_{i=1}^{N}\nabla L_i$ | Exact but slow and memory-heavy |
| Stochastic GD | 1 | $\nabla L_i$ | Very fast updates but noisy |
| Mini-batch GD | $B$ (often 32 to 256) | $\frac{1}{B}\sum_{i \in \text{batch}}\nabla L_i$ | Best balance, vectorises well on GPUs |

In practice, mini-batch SGD is the default. Its noise can help escape poor regions.

**Viva line:** Mini-batch gives a good gradient estimate per step and uses GPU parallelism, so it is what people actually mean by SGD in deep learning.

## c6-dsa-three-with-complexity

> Explain BFS, DFS and Dijkstra's algorithm, give the time complexity of each, and say when to use which.

BFS and DFS are the two basic graph traversals, both running in $O(V + E)$ time. Dijkstra's algorithm finds shortest paths in a weighted graph with no negative edges, in $O((V + E)\log V)$ time with a binary heap. 

### BFS (Breadth-First Search)

BFS explores a graph level by level, using a **queue** (first in, first out). It visits a start vertex, then all its neighbours, then their neighbours, and so on. 

- Time: $O(V + E)$, since each vertex is enqueued once and each edge is examined once. 
- In an unweighted graph, the first time BFS reaches a vertex gives the shortest path (fewest edges) to it. 

### DFS (Depth-First Search)

DFS goes as deep as possible along one path before backtracking, using a **stack** or recursion. 

- Time: $O(V + E)$. 
- Typical uses: cycle detection, topological sort, and finding connected components. 

### Dijkstra's algorithm

Dijkstra is a **greedy** algorithm. It repeatedly picks the unvisited vertex with the smallest known distance and relaxes (updates) the distances to its neighbours. 

- Time: $O((V + E)\log V)$ with a binary heap. 
- It fails with negative edge weights. 

### When to use which

| Situation | Algorithm |
|---|---|
| Unweighted graph, shortest path or level structure | BFS |
| Connectivity, cycles, topological order, components | DFS |
| Weighted graph, no negative weights | Dijkstra |
| Weighted graph with negative weights | Bellman-Ford (not covered in your note) |

Prof. Rao's rule summarises it: no weights, use BFS; weights and none negative, use Dijkstra; negative weights, use Bellman-Ford.

## c7-fin-three-with-examples

> Explain present value, future value and annuities, with a worked numerical example of each.

Future value and present value are two directions of the same idea: money today is worth more than the same money later because it can earn interest . An annuity is a series of equal payments, and its value is the sum of the present values of those payments.

### Future value (FV)

**Future value** is what a sum today grows to after earning interest at rate $r$ for $n$ periods . The formula is $FV = PV(1+r)^n$ .

**Given:** PV = 1,000, $r = 5\%$, $n = 3$ years.
**Approach:** Multiply the PV by $(1.05)^3$.

$$FV = 1000 \times 1.05^3 = 1000 \times 1.157625 = 1157.63$$

**Answer: FV = 1,157.63**

### Present value (PV)

**Present value** is what a future sum is worth today, discounted at rate $r$ for $n$ periods . The formula is $PV = \frac{FV}{(1+r)^n}$ .

**Given:** FV = 2,000, $r = 8\%$, $n = 2$ years.
**Approach:** Divide the FV by $(1.08)^2 = 1.1664$.

$$PV = \frac{2000}{1.1664} = 1714.68$$

**Answer: PV = 1,714.68**

A common mistake is multiplying by $(1+r)^n$ instead of dividing. The PV must always be smaller than the FV when $r > 0$.

### Annuities

Not in your notes. From general knowledge: an **annuity** is a series of equal payments $PMT$ at regular intervals. For an ordinary annuity (payments at the end of each period), the present value is the sum of each payment discounted back, which simplifies to:

$$PV = PMT \times \frac{1-(1+r)^{-n}}{r}$$

The fraction is the annuity factor, which tells you how many years of payments one unit per year is worth today.

**Given:** $PMT = 500$, $r = 10\%$, $n = 3$ years.
**Approach:** Find the annuity factor, then multiply by $PMT$.

$$\text{Annuity factor} = \frac{1-1.1^{-3}}{0.1} = \frac{1-0.751315}{0.1} = 2.486852$$

$$PV = 500 \times 2.486852 = 1243.43$$

**Answer: PV of annuity = 1,243.43**

## c8-ent-connect

> What are an MVP, a pivot and validated learning? Give an example of each and explain how they connect.

An **MVP** (minimum viable product) is the smallest thing you can put in front of real customers to test a hypothesis and learn from it. A **pivot** is a structured change to one part of your strategy, based on what you learned. **Validated learning** is the evidence you gain from a test about whether your assumptions hold.

### MVP

An MVP is not a half-built product. It is the simplest version that lets you test your riskiest assumption with real customers [S1]. For example, Dropbox tested demand with a short explainer video before building the full syncing product. The video was the MVP, and the sign-up response was the test.

### Pivot

A **pivot** is a structured change of one part of the strategy: the customer, the problem, or the channel [S1]. It is a deliberate change of direction, not a random one. For example, Instagram began as Burbn, a check-in app with many features. Its team noticed that users mainly wanted to share photos, so they pivoted to a simple photo-sharing app.

### Validated learning

Not in your notes. From general knowledge: **validated learning** is what you know for certain after a test, such as whether real customers actually want the solution and will pay for it. It turns a guess into evidence. In the Build, Measure, Learn loop, it is the output of the Learn step [S1].

### How they connect

The three form one cycle. You build an MVP to test your riskiest assumption, measure how customers respond, and turn the results into validated learning. If the learning shows the current plan is not working, you pivot to a new customer, problem or channel and run the loop again [S1].
