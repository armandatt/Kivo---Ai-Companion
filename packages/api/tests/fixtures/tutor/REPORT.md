# Tutor eval

Run 2026-12-08T08:05:56.321Z · 20 questions · Claude Haiku 5.5 · real tutor code, test database.

## Scores by setting

| Setting | Checks passed | Correctness | Clarity | Structure | Notes use | Length fit | Avg words | Cost / answer | Latency |
|---|---|---|---|---|---|---|---|---|---|
| v2-low | 19/20 | 4.90 | 4.80 | 4.65 | 4.45 | 4.50 | 187 | $0.00095 | 6.6 s |

Checks are code (answer first, length band ±20%, structure for the kind of question, KaTeX and Mermaid, given sources only, "Not in your notes", Hinglish, required facts). Grades are a separate Claude call on a fixed rubric, 1–5: a guide, not the final word.

## What failed a check

- **v2-low · 11-cn-compare**: 114 words, band 150–300

## Correctness by kind of question (grader, 1–5)

| Kind | v2-low |
|---|---|
| concept | 5.0 |
| process | 4.7 |
| comparison | 5.0 |
| in_notes | 5.0 |
| exam 5 | 5.0 |
| numerical | 5.0 |
| exam 10 | 5.0 |
| not_in_notes | 4.0 |

## Side by side (blind)

Each question's answers are in a shuffled order, labelled A, B, C…; which is which is in the key at the end. Judge before looking.

### 01-os-concept

> What is a deadlock?

#### A

A **deadlock** is a situation where a set of processes are all blocked, each waiting for a resource that another process in the same set holds, so none of them can ever continue [S1] .

Four conditions must all hold at once for a deadlock to occur, known as the **Coffman conditions** :

1. **Mutual exclusion**: a resource is held by one process at a time .
2. **Hold and wait**: a process holds one resource while waiting for another .
3. **No preemption**: a resource cannot be taken away, only released by the process holding it .
4. **Circular wait**: P1 waits for P2, P2 waits for P3, and so on until Pn waits for P1 .

A simple picture: process A holds printer and wants scanner, while process B holds scanner and wants printer. Neither can move, and the cycle is the deadlock.

Your note's mnemonic for the four conditions is "My Hostel Never Closes" .

The note lists three ways to handle deadlocks: prevention (break one of the four conditions), avoidance (the Banker's algorithm, which checks that a state is safe before granting a request), and detection and recovery (look for a cycle in a wait-for graph, then kill a process or preempt) .

### 02-os-process

> How does the Banker's algorithm decide whether a state is safe?

#### A

The Banker's algorithm calls a state **safe** if there is at least one order, a **safe sequence**, in which every process can obtain its remaining need, run to completion, and release everything it holds. If no such order exists, the state is unsafe and the request is refused. [S1]

### The inputs

- **Max**: the most of each resource a process may ever claim.
- **Allocation**: what each process currently holds.
- **Need** = Max − Allocation, the amount it may still request. [S1]
- **Available**: the resources free right now. [S1]

### The safety check, step by step

1. Set Work = Available, and set Finish[i] = false for every process i. [S1]
2. Find a process i where Finish[i] is false and Need[i] ≤ Work.
3. If you find one, pretend it runs to completion: Work = Work + Allocation[i], and Finish[i] = true. Go back to step 2.
4. If no such process exists, stop. If Finish is true for every process, the state is safe and the order you picked is the safe sequence. Otherwise it is unsafe.

When a request arrives, the system first pretends to grant it, updates Allocation and Available, and then runs this check. It keeps the grant only if the resulting state is safe.

### Worked example

Suppose there are 3 processes and 10 instances of one resource type, with Available = 3.

| Process | Allocation | Max | Need |
|---|---|---|---|
| P0 | 1 | 4 | 3 |
| P1 | 2 | 5 | 3 |
| P2 | 2 | 6 | 4 |

Start with Work = 3. P0 needs 3 ≤ 3, so it can finish. Work becomes 3 + 1 = 4. P1 needs 3 ≤ 4, so it finishes. Work becomes 4 + 2 = 6. P2 needs 4 ≤ 6, so it finishes. The safe sequence is ⟨P0, P1, P2⟩, so the state is safe.

**Answer: The state is safe because the sequence ⟨P0, P1, P2⟩ lets every process finish.**

### A common mistake

Safe does not mean that no deadlock can ever happen. It means the system can still finish every process in some order, so it avoids deadlock by refusing any request that would leave no such order.

In the note, the algorithm is listed under avoidance, and the four Coffman conditions are how deadlock arises. [S1]

### 03-os-compare

> Compare paging and segmentation.

#### A

Paging divides memory into fixed-size blocks, while segmentation divides it into variable-size blocks that follow the program's logical units. Not in your notes. From general knowledge:

| Aspect | Paging | Segmentation |
|---|---|---|
| **Unit** | Fixed-size pages (memory frames are the same size) | Variable-size segments (code, stack, data, and so on) |
| **Size of blocks** | Set by the hardware | Set by the program's logical structure |
| **Programmer's view** | Linear address space, unaware of the division | Program sees a collection of named segments |
| **Address form** | Page number and offset | Segment number and offset |
| **Fragmentation** | Internal fragmentation (last page partly empty) | External fragmentation (gaps between variable-size segments) |
| **Table** | Page table, one per process | Segment table, with base and limit for each segment |
| **Protection and sharing** | Harder, since pages don't match logical units | Easier, since a whole segment can be shared or protected |

Use paging when simple, fast allocation with no external fragmentation matters most. Use segmentation when matching the program's logical structure matters, for sharing and protection.

### 04-os-in-notes

> What mnemonic did our professor give for the deadlock conditions?

#### A

Your professor's mnemonic is **"My Hostel Never Closes"**, where each word stands for one of the four Coffman conditions that must all hold for a deadlock to occur [S1].

- **M**: Mutual exclusion
- **H**: Hold and wait
- **N**: No preemption
- **C**: Circular wait

Since all four must hold at once, breaking any one of them is enough to prevent deadlock, which is the idea behind deadlock prevention [S1].

### 05-os-exam5

> 5-mark answer on deadlocks (5 marks)

#### A

A **deadlock** is a situation where a set of processes are all blocked, each waiting for a resource held by another process in the same set [S1]. It can only happen when four conditions hold at the same time, and the main ways of handling deadlocks each target one of them.

### Four necessary conditions

1. **Mutual exclusion**: a resource is held by one process at a time [S1].
2. **Hold and wait**: a process holds one resource while waiting for another [S1].
3. **No preemption**: a resource cannot be taken away, only released by the process holding it [S1].
4. **Circular wait**: P1 waits for P2, P2 waits for P3, and so on until Pn waits for P1 [S1].

Prof. Iyer's mnemonic for these is "My Hostel Never Closes" [S1]. All four must hold at once, so breaking any one of them prevents deadlock [S1].

### Handling deadlocks

- **Prevention**: break one of the four conditions, for example by ordering resources to stop circular wait [S1].
- **Avoidance**: the Banker's algorithm checks that the state stays safe before granting a request [S1].
- **Detection and recovery**: build a wait-for graph, look for a cycle, then kill a process or preempt a resource [S1].

### 06-os-numerical

> Round robin with quantum 4: P1 (burst 10), P2 (burst 4), P3 (burst 6), all arrive at time 0 in that order. Find the average waiting time.

#### A

The average waiting time is $\frac{26}{3} \approx 8.67$ time units.

**Given**

- Quantum $q = 4$
- P1: burst 10, arrival 0
- P2: burst 4, arrival 0
- P3: burst 6, arrival 0
- Arrival order: P1, P2, P3

**Approach**

Round Robin gives each process up to one quantum in turn, so simulate the ready queue. Then take each completion time, work out turnaround time, and subtract the burst time to get waiting time [S1].

**Working**

1. Build the Gantt chart, one quantum at a time:

| Time | 0–4 | 4–8 | 8–12 | 12–16 | 16–18 | 18–20 |
|---|---|---|---|---|---|---|
| Running | P1 | P2 | P3 | P1 | P3 | P1 |
| Remaining after slice | P1: 6 | P2 done | P3: 2 | P1: 2 | P3 done | P1 done |

2. Completion times: P1 = 20, P2 = 8, P3 = 18.
3. Turnaround time = completion − arrival (arrival is 0):
   - P1: 20 − 0 = 20
   - P2: 8 − 0 = 8
   - P3: 18 − 0 = 18
4. Waiting time = turnaround − burst:
   - P1: 20 − 10 = 10
   - P2: 8 − 4 = 4
   - P3: 18 − 6 = 12
5. Average waiting time = $\frac{10 + 4 + 12}{3} = \frac{26}{3} \approx 8.67$

**Answer: average waiting time = 26/3 ≈ 8.67 time units**

### 07-dsa-process-code

> Explain DFS step by step with Python code.

#### A

**Depth-first search (DFS)** explores a graph by going as deep as possible along one branch before backtracking. Your note says it uses a stack or recursion and runs in O(V + E) time . The graph is usually stored as an adjacency list .

### The steps

1. Mark the start vertex as visited and process it.
2. Pick the first neighbour that is not yet visited.
3. Recurse (or push onto the stack) from that neighbour, and repeat step 2 from there.
4. When a vertex has no unvisited neighbours, backtrack to the previous vertex and try its next neighbour.
5. Stop when every vertex reachable from the start has been visited.

### Python code (recursive)

```python
graph = {
    'A': ['B', 'C'],
    'B': ['D'],
    'C': ['D', 'E'],
    'D': [],
    'E': [],
}

def dfs(graph, node, visited=None, order=None):
    if visited is None:
        visited = set()
        order = []
    visited.add(node)       # step 1: mark and process
    order.append(node)
    for nb in graph[node]:  # step 2: try each neighbour
        if nb not in visited:
            dfs(graph, nb, visited, order)  # step 3: go deeper
    return order            # step 5: all reachable vertices done

print(dfs(graph, 'A'))
```

### Trace

- Start at A, visit it. Its neighbours are B and C; go to B first.
- B visits D. D has no neighbours, so backtrack to B, then to A.
- A's next neighbour is C. C's neighbour D is already visited, so go to E.
- E has no neighbours. Everything is visited.

Output: `['A', 'B', 'D', 'C', 'E']`

### Iterative version (explicit stack)

The same idea without recursion: push neighbours, then pop the most recent one. Pushing in reverse keeps the same visiting order.

```python
def dfs_stack(graph, start):
    visited, order = set(), []
    stack = [start]
    while stack:
        node = stack.pop()
        if node in visited:
            continue
        visited.add(node)
        order.append(node)
        for nb in reversed(graph[node]):
            if nb not in visited:
                stack.append(nb)
    return order
```

**Common mistake:** leaving out the `visited` check. On a graph with a cycle, the search then loops forever.

### 08-dsa-concept

> Why does Dijkstra's algorithm fail with negative edge weights?

#### A

Dijkstra's algorithm fails with negative edge weights because it assumes that once a vertex is picked with the smallest tentative distance, that distance can never get smaller. A negative edge can later reach that vertex by a cheaper route, which breaks this assumption. 

### The greedy assumption

Dijkstra is **greedy**: it repeatedly takes the unvisited vertex with the smallest distance and relaxes its outgoing edges. Once a vertex is taken, its distance is treated as final.

This is safe only when every edge weight is non-negative, because extending a path never makes it shorter.

### A small example

Suppose there are three vertices, A, B and C, with edges A→B of weight 2, A→C of weight 5 and C→B of weight -4.

- Start at A with distance 0. Relax the edges: B gets 2, C gets 5.
- Dijkstra picks B (distance 2) and finalises it.
- Then it relaxes C, which gives C distance 5. Its path to B through C would cost 5 + (-4) = 1, which is cheaper than 2, but B is already finalised, so the algorithm never updates it.

The result says the shortest distance to B is 2, but the true shortest distance is 1.

### Why Bellman-Ford is needed

Prof. Rao's rule gives the choice directly: no weights means BFS, non-negative weights means Dijkstra, and negative weights means Bellman-Ford. Bellman-Ford does not finalise vertices early. It relaxes every edge up to V - 1 times, so it can correct earlier mistakes, at a cost of O(VE).

**Answer: Dijkstra fails with negative weights because its greedy choice finalises a vertex too early, so a later negative edge cannot improve it.**

### 09-dsa-in-notes

> What rule did Prof. Rao give for choosing a shortest-path algorithm?

#### A

Prof. Rao's rule picks the algorithm by the kind of edge weights the graph has: no weights means BFS, non-negative weights means Dijkstra, and negative weights mean Bellman-Ford. 

- **No weights:** use **BFS**. It finds shortest paths in an unweighted graph in $O(V + E)$ time. 
- **Weights, none negative:** use **Dijkstra**. It greedily picks the unvisited vertex with the smallest distance and relaxes its edges. 
- **Negative weights:** use **Bellman-Ford**. Dijkstra fails when an edge weight is negative. 

In short, check the weights first, then pick the simplest algorithm that handles them.

### 10-dsa-exam10

> Graph traversal: BFS and DFS (10 marks)

#### A

BFS and DFS are the two basic ways to visit every vertex of a graph. They differ in order: BFS spreads out level by level, while DFS goes as deep as it can before backtracking [S1]. Both run in O(V + E) time [S1].

## Breadth-first search (BFS)

BFS uses a **queue**. You enqueue the source vertex, then repeatedly dequeue a vertex and enqueue its unvisited neighbours [S1]. Because it finishes each distance level before the next, it gives the **shortest path** in an unweighted graph [S1]. Prof. Rao's rule points to BFS when the graph has no weights [S1].

## Depth-first search (DFS)

DFS uses a **stack**, either explicitly or through recursion [S1]. It goes deep along one path, then backtracks when a vertex has no unvisited neighbours [S1]. Its typical uses are cycle detection, topological sort and connected components [S1].

Not in your notes. From general knowledge: both traversals keep a visited marker, so no vertex is processed twice and cycles do not loop forever.

## Worked example

Take the undirected graph below, starting at A, with neighbours taken in alphabetical order.

```mermaid
flowchart LR
  A --- B
  A --- C
  B --- D
  C --- E
```

- **BFS trace:** dequeue A and enqueue B, C. Dequeue B and enqueue D. Dequeue C and enqueue E. Visit order: A, B, C, D, E.
- **DFS trace:** pop A and push C, then B, so B is popped first. Visit B, then D. D has no new neighbours, so backtrack to C, then E. Visit order: A, B, D, C, E.

The two orders differ, and the DFS order does not follow distance from A.

## Comparison

| Aspect | BFS | DFS |
|---|---|---|
| Data structure | Queue [S1] | Stack or recursion [S1] |
| Visit order | Level by level [S1] | Deep first, then backtrack [S1] |
| Shortest path (unweighted) | Yes [S1] | Not listed in your notes |
| Typical uses | Shortest paths, level order | Cycle detection, topological sort, connected components [S1] |
| Time | O(V + E) [S1] | O(V + E) [S1] |

## Advantages and disadvantages

- **BFS advantage:** it finds shortest paths in unweighted graphs [S1]. **Disadvantage:** it is only the right tool without weights; with weights, Prof. Rao's rule moves you to Dijkstra or Bellman-Ford [S1].
- **DFS advantage:** it suits structural problems such as cycle detection, topological sort and connected components [S1]. **Disadvantage:** as the example shows, its visit order does not reflect distance, so it is the wrong choice for shortest paths.

## Conclusion

Use BFS when you need level-by-level exploration or shortest unweighted distances. Use DFS when the problem depends on the deep structure of the graph, such as cycles or ordering. Both run in O(V + E), so the choice depends on the question asked [S1].

### 11-cn-compare

> TCP vs UDP

#### A

TCP is a **connection-oriented**, reliable, in-order protocol with flow and congestion control, while UDP is **connectionless** and gives speed over reliability [S1].

| Aspect | TCP | UDP |
|---|---|---|
| Connection | Set up first with a three-way handshake (SYN, SYN-ACK, ACK) [S1] | Connectionless, no setup [S1] |
| Reliability | Reliable delivery [S1] | No reliability [S1] |
| Ordering | In-order delivery [S1] | No ordering [S1] |
| Flow control | Receiver window [S1] | Not in your notes |
| Congestion control | Slow start, then congestion avoidance [S1] | Not in your notes |
| Typical uses | Most applications that need complete, ordered data | DNS, video calls, games [S1] |

Use TCP when every byte must arrive in order, and UDP when speed matters more than reliability, such as live video or games [S1].

### 12-cn-process

> Explain the TCP three-way handshake.

#### A

The TCP three-way handshake sets up a **connection** between client and server using three messages: SYN, SYN-ACK, then ACK. [S1] Both sides confirm the connection before any data is sent.

1. The client sends a **SYN** segment to the server, asking to open a connection.
2. The server replies with a **SYN-ACK**. It acknowledges the client's SYN and sends its own SYN to open the other direction.
3. The client sends an **ACK** confirming the server's SYN. The connection is now established and data can flow.

```mermaid
sequenceDiagram
    Client->>Server: SYN
    Server->>Client: SYN-ACK
    Client->>Server: ACK
```

The handshake takes three messages because each side's SYN needs its own acknowledgement, and the middle message carries the server's ACK and SYN together.

Not in your notes. From general knowledge: each SYN carries a random initial sequence number, and the ACKs confirm the other side's number plus one.

### 13-cn-not-in-notes

> How does QUIC achieve 0-RTT connection setup?

#### A

Not in your notes. From general knowledge: QUIC achieves **0-RTT** (zero round-trip time) by sending application data in its first packet, using keys saved from an earlier connection to the same server. The client does not wait for a handshake to finish before sending its request.

How it works on a repeat visit:

1. On the first connection, the client and server complete a handshake (1-RTT) and the server issues a **session ticket** that stores the shared secret for resumption.
2. The client saves that ticket along with the server's transport settings.
3. On the next visit, the client sends its handshake message and encrypted request data together in the first packet, encrypted with keys derived from the saved ticket.
4. The server checks the ticket and can answer straight away, so no round trip is spent before data flows.

The main caveat is that 0-RTT data can be replayed by an attacker, which creates a **replay attack** risk. For this reason, servers usually accept 0-RTT only for requests that are safe to repeat, such as an idempotent GET.

For comparison, your note says TCP needs a three-way handshake before data can move [S1]. TLS over TCP then adds its own round trip, so a fresh connection costs more round trips than QUIC does.

### 14-dl-concept

> What is the vanishing gradient problem?

#### A

The vanishing gradient problem is when the gradients that reach the early layers of a deep network become extremely small, so those layers barely learn. It happens because backpropagation multiplies many derivatives together, and with sigmoid or tanh those derivatives are less than 1 [S1].

**Why it happens**

Backpropagation applies the chain rule layer by layer from the output back to the input [S1]. Each layer contributes a factor, and for a deep stack these factors multiply:

$$\frac{\partial L}{\partial w_1} = \frac{\partial L}{\partial a_n}\cdot\frac{\partial a_n}{\partial a_{n-1}}\cdots\frac{\partial a_2}{\partial a_1}\cdot\frac{\partial a_1}{\partial w_1}$$

The sigmoid derivative $\sigma'(z)=\sigma(z)(1-\sigma(z))$ is at most $0.25$. If each of ten layers contributes about $0.25$, the product is $0.25^{10}\approx 10^{-6}$, so the earliest weights receive almost no update.

**Effect on training**

- Early layers learn very slowly or stop changing, while later layers still learn.
- Gradient descent updates $w \leftarrow w - \eta \frac{\partial L}{\partial w}$ make almost no progress for those weights [S1].
- The network can look stuck even though the loss is still high.

**Common remedies**

- Use ReLU or similar activations, whose derivative is $1$ for positive inputs.
- Use good initialisation such as He or Xavier [S1].
- Use batch normalisation [S1].
- Use residual connections, which give gradients a direct path backwards [S1].

**Answer:** Gradients shrink exponentially with depth when many derivatives below 1 are multiplied, and the fixes are ReLU, He/Xavier initialisation, batch norm and residual connections [S1].

### 15-dl-numerical

> With learning rate 0.1, a weight of 0.5 and a gradient of 2, what is the weight after one gradient descent step?

#### A

The weight after one step is **0.3**. Gradient descent subtracts the learning rate times the gradient from the current weight, and the rule comes from your note [S1].

**Given:** $w = 0.5$, $\eta = 0.1$, $\frac{\partial L}{\partial w} = 2$

**Approach:** Apply the update rule $w \leftarrow w - \eta \frac{\partial L}{\partial w}$ once.

1. Compute the step size: $\eta \times \frac{\partial L}{\partial w} = 0.1 \times 2 = 0.2$
2. Subtract it from the weight: $w_{\text{new}} = 0.5 - 0.2 = 0.3$

**Answer: $w_{\text{new}} = 0.3$**

The gradient is positive, so the weight moves down, which lowers the loss.

### 16-dl-hinglish

> Backpropagation kya hota hai? Simple mein samjhao · Hinglish learner

#### A

**Backpropagation** ek method hai jisse neural network ko pata chalta hai ki har weight ko kitna aur kis direction mein badalna hai, taaki loss kam ho. Ye **chain rule** ko network mein output se input ki taraf peeche lagane ka kaam karta hai [S1].

**Simple intuition:** Socho ek factory line hai jahan final product mein galti hai. Galti ka blame line ke har worker tak peeche jaata hai, aur har worker dekhta hai ki uske kaam ne kitna asar dala. Backprop har weight ke liye wahi "blame" calculate karta hai.

Steps:
1. Forward pass: input se output tak prediction nikaalo.
2. Loss compute karo, jaise $L$.
3. Output layer se shuru karke, har layer ke liye $\frac{\partial L}{\partial w}$ nikaalo chain rule se [S1].
4. In gradients ko gradient descent mein use karo: $w \leftarrow w - \eta \frac{\partial L}{\partial w}$ [S1].

Example: agar $L = (y - \hat{y})^2$ aur $\hat{y} = wx$, to $\frac{\partial L}{\partial w} = \frac{\partial L}{\partial \hat{y}} \cdot \frac{\partial \hat{y}}{\partial w} = -2(y - \hat{y}) \cdot x$. Ye chain rule ka seedha use hai.

Common mistake: backprop ko training ka poora algorithm samajhna galat hai. Ye sirf gradients nikaalta hai, aur weights ka update gradient descent karta hai.

### 17-fin-numerical

> What is the present value of ₹11,000 received in 2 years at 10% interest per year?

#### A

The present value is about **₹9,090.91**: that is what ₹11,000 received in 2 years is worth today at 10% a year.

**Given:** FV = ₹11,000, r = 10% = 0.10, n = 2 years

**Approach:** Discount the future value back with $PV = \frac{FV}{(1 + r)^n}$ [S1].

Steps:
1. Compute the compounding factor: $(1 + 0.10)^2 = 1.21$
2. Divide the future value by it: $PV = \frac{11000}{1.21}$
3. Evaluate: $PV \approx 9090.91$

Intuitively, ₹9,090.91 invested at 10% for 2 years grows to ₹11,000, so the two amounts are equivalent today. [S1]

**Answer: PV ≈ ₹9,090.91**

### 18-fin-concept

> What is NPV and why does it matter?

#### A

**Net present value (NPV)** is the value today of a project's future cash flows minus the cost of starting it. Your note defines it as the sum of discounted cash flows minus the initial investment, and a project is accepted when NPV > 0 [S1].

Each future cash flow is discounted back to today using $PV = \frac{FV}{(1+r)^n}$ [S1], because money today is worth more than the same money later, since it can earn interest [S1].

**Worked example:** Invest $1000 at $r = 10\%$, and receive $600 at the end of each of years 1 and 2.

$$PV_1 = \frac{600}{1.1} = 545.45, \quad PV_2 = \frac{600}{1.1^2} = 495.87$$

$$NPV = 545.45 + 495.87 - 1000 = 41.32$$

Since NPV > 0, the project is accepted.

Not in your notes. From general knowledge: NPV matters because it expresses every cash flow in today's money, so projects with different timing and size can be compared on one scale. A positive NPV means the project earns more than the required rate $r$, so it adds value for the investor. NPVs of separate projects can also be added together.

### 19-ent-hinglish

> MVP aur prototype mein kya difference hai? · Hinglish learner

#### A

**MVP** aur **prototype** dono early version hain, lekin dono ka purpose alag hai. MVP real customers ke saath hypothesis test karne ke liye hota hai, jabki prototype mostly idea ya design ko check karne ke liye banta hai.

Not in your notes. From general knowledge: prototype ek rough model hota hai jo dikhata hai ki product kaisa dikhega ya kaam karega, aur ye aksar internal testing ya feedback ke liye banta hai.

| Point | MVP | Prototype |
|---|---|---|
| Purpose | Real customers se learning lena [S1] | Design ya feasibility check karna |
| Kiske saath test hota hai | Actual customers | Usually team ya chune hue testers |
| Kitna complete hota hai | Smallest working version jo real value de [S1] | Rough, aksar incomplete |
| Main sawal | Kya customers ise use karenge ya pay karenge? | Kya ye idea kaam karega? |

MVP tab use karo jab tumhe market se validation chahiye, aur prototype tab jab tumhe design ya technical idea pehle dekhna ho.

Yaad rakhne wali baat: MVP "half-built product" nahi hota, balki woh smallest thing hota hai jo customers ke saath test ho sake [S1].

### 20-ent-concept

> What is product-market fit?

#### A

Not in your notes. From general knowledge: **product-market fit** is the point where your product solves a real problem for a clearly defined group of customers well enough that they want it and would be upset to lose it.

In plain words, growth starts coming from customers' demand instead of from constant pushing. A simple example: a food truck that sells out daily and has regulars queuing has fit, while one that sells little despite heavy promotion does not.

Common signs of fit include:

- Many customers say they would be very disappointed if the product disappeared.
- Retention stays high after the first use.
- Referrals and word of mouth grow without much paid effort.

A common mistake is treating a few enthusiastic early users as fit. Fit needs repeated, measurable demand across a defined segment.

In the lean loop, you look for fit by running small tests with an MVP, the smallest thing you can put in front of real customers to test a hypothesis [S1]. If the results show no pull, you make a structured change to one part of the strategy, a pivot [S1].


## Key

- 01-os-concept: A = v2-low
- 02-os-process: A = v2-low
- 03-os-compare: A = v2-low
- 04-os-in-notes: A = v2-low
- 05-os-exam5: A = v2-low
- 06-os-numerical: A = v2-low
- 07-dsa-process-code: A = v2-low
- 08-dsa-concept: A = v2-low
- 09-dsa-in-notes: A = v2-low
- 10-dsa-exam10: A = v2-low
- 11-cn-compare: A = v2-low
- 12-cn-process: A = v2-low
- 13-cn-not-in-notes: A = v2-low
- 14-dl-concept: A = v2-low
- 15-dl-numerical: A = v2-low
- 16-dl-hinglish: A = v2-low
- 17-fin-numerical: A = v2-low
- 18-fin-concept: A = v2-low
- 19-ent-hinglish: A = v2-low
- 20-ent-concept: A = v2-low
