> [!nova] Deadlocks and CPU Scheduling

A deadlock is a situation where a set of processes are all stuck, each waiting for a resource that another process in the same set holds. This note covers the four conditions that must hold for a deadlock, the three ways to handle it, the Banker's algorithm, and, in the second half of the note, the basics of CPU scheduling.

### What a deadlock is

Picture two people at a narrow door, each holding one half of a pair of scissors and waiting for the other half. Neither can finish, and neither will let go. That is a deadlock: every process in the set is blocked, and each is waiting on something only another blocked process can release.

### The four necessary conditions (Coffman)

A deadlock can only happen if all four of these hold at the same time:

1. **Mutual exclusion**: a resource is held by one process at a time. Only one process can use a printer or a lock at once.
2. **Hold and wait**: a process holds one resource while waiting for another.
3. **No preemption**: a resource cannot be taken away from a process; it can only be released voluntarily.
4. **Circular wait**: P1 waits for P2, P2 waits for P3, and so on until Pn waits for P1.

> [!definition]
> **Deadlock**: a set of processes is deadlocked when each process in the set is waiting for a resource held by another process in the set.

Prof. Iyer's mnemonic for the four conditions is **"My Hostel Never Closes"**: Mutual exclusion, Hold and wait, No preemption, Circular wait. Remember that all four must hold together. If even one is false, no deadlock can occur.

### A small example

Two processes, P1 and P2, and two resources, R1 and R2 (each with one instance):

- P1 holds R1 and requests R2.
- P2 holds R2 and requests R1.

Neither can proceed. The two conditions are satisfied as follows: mutual exclusion (each resource is held by one process), hold and wait (each holds one and wants the other), no preemption (neither can be forced to give up its resource), and circular wait (P1 waits for P2, and P2 waits for P1).

### Handling deadlocks

There are three broad strategies:

- **Prevention**: break one of the four conditions. For example, order all resources and require processes to request them in increasing order, which stops circular wait.
- **Avoidance**: before granting a request, check whether the resulting state is safe. The Banker's algorithm does this.
- **Detection and recovery**: let deadlocks happen, detect them, then recover. Build a wait-for graph, look for a cycle, and then kill a process or preempt a resource.

```mermaid
flowchart LR
    P1 -->|waits for| P2
    P2 -->|waits for| P1
```

*The wait-for graph above has a cycle (P1 → P2 → P1), so these two processes are deadlocked.*

> [!tip] Exam tip
> Prevention, avoidance and detection are different strategies. Prevention makes deadlock impossible by design, avoidance decides case by case whether a request is safe, and detection accepts that deadlock may occur and fixes it afterwards.

#### How prevention works, condition by condition

Breaking any one condition is enough. These are the usual ways, explained in my own words:

- Mutual exclusion: make resources sharable where possible. Some resources, such as a printer, cannot be shared, so this is often impossible.
- Hold and wait: require a process to request all its resources at once, or to release what it holds before asking for more.
- No preemption: if a process that holds resources must wait, take its resources away and give them back later.
- Circular wait: impose a total order on resources and only allow requests in increasing order. This is the approach named in the note.

> [!warning]
> Prevention is safe but often wasteful. Holding resources early or forcing a fixed order can leave resources idle for a long time.

### Banker's algorithm

The Banker's algorithm is an avoidance method. It keeps track of how much each process might need and only grants a request if the system stays in a safe state.

**Key terms**

- **Max**: the most of each resource a process may ever need.
- **Allocation**: how much of each resource a process currently holds.
- **Need** = Max − Allocation. This is what the process still has to request.
- **Available**: how much of each resource is free right now.

> [!definition]
> **Safe state**: a state is safe if there is some order, called a safe sequence, in which every process can get its Need from Available, run to completion, and give back its Allocation.

**How the safety check works**

1. Set Work = Available. Set Finish[i] = false for every process.
2. Find a process i where Finish[i] is false and Need[i] ≤ Work.
3. If you find one, pretend it runs to completion: Work = Work + Allocation[i], and Finish[i] = true.
4. Repeat until no such process can be found.
5. If every Finish[i] is true, the state is safe. Otherwise it is unsafe.

**Worked example (one resource type, Available = 3)**

| Process | Max | Allocation | Need |
|---|---|---|---|
| P1 | 4 | 1 | 4 − 1 = 3 |
| P2 | 5 | 2 | 5 − 2 = 3 |
| P3 | 2 | 0 | 2 − 0 = 2 |

Start with Work = 3, all Finish false.

- P3: Need 2 ≤ 3, so run it. Work = 3 + 0 = 3. Finish[P3] = true.
- P1: Need 3 ≤ 3, so run it. Work = 3 + 1 = 4. Finish[P1] = true.
- P2: Need 3 ≤ 4, so run it. Work = 4 + 2 = 6. Finish[P2] = true.

All processes finish, so the state is safe. The safe sequence is ⟨P3, P1, P2⟩.

> [!warning]
> A safe state does not mean no deadlock will ever happen. It means the system can always find an order that avoids one. Also, Need is computed from Max, so Max must be declared in advance.

### CPU scheduling

The second half of the note covers how the CPU picks which process to run next.

**Key measures**

- **Turnaround time** = completion − arrival.
- **Waiting time** = turnaround time − burst time.

**Algorithms**

- **FCFS (first come, first served)**: processes run in arrival order. Its main problem is the **convoy effect**: one long process at the front makes many short ones wait.
- **SJF (shortest job first)**: runs the process with the smallest burst time next. It gives the optimal average waiting time, but it needs burst times in advance, which are usually only estimated.
- **Round Robin**: each process gets a time quantum q in turn. It gives good response time, because every process gets the CPU regularly.

**Worked example (FCFS, all arrive at time 0)**

Processes in order: P1 (burst 24), P2 (burst 3), P3 (burst 3).

- Completion: P1 = 24, P2 = 27, P3 = 30.
- Turnaround = completion − arrival: P1 = 24, P2 = 27, P3 = 30.
- Waiting = turnaround − burst: P1 = 24 − 24 = 0, P2 = 27 − 3 = 24, P3 = 30 − 3 = 27.
- Average waiting = (0 + 24 + 27) / 3 = 17.

If P2 and P3 ran first, the average would fall sharply. That is the convoy effect.

> [!tip] Exam tip
> Always check whether a question asks for turnaround or waiting time. Waiting time is turnaround minus burst time, so the two differ by exactly the burst time.

### Summary

- A deadlock is a set of processes, each waiting for a resource held by another in the set.
- All four Coffman conditions must hold together: mutual exclusion, hold and wait, no preemption, circular wait ("My Hostel Never Closes").
- Handle deadlocks by prevention (break a condition), avoidance (Banker's algorithm), or detection and recovery (wait-for graph).
- Banker's algorithm uses Need = Max − Allocation and checks whether a safe sequence exists.
- Waiting time = turnaround − burst; turnaround = completion − arrival.
- FCFS suffers from the convoy effect, SJF is optimal for average waiting but needs burst times, and Round Robin gives good response time.

### Self-check

```kio-quiz
{"questions":[{"q":"Which of the following is NOT one of the four Coffman conditions?","choices":["Mutual exclusion","Hold and wait","Starvation","Circular wait"],"answer":2,"why":"The four conditions are mutual exclusion, hold and wait, no preemption, and circular wait. Starvation is a different problem."},{"q":"A process has Max = 6 and Allocation = 4 for a resource. What is its Need?","choices":["10","2","4","6"],"answer":1,"why":"Need = Max − Allocation = 6 − 4 = 2."},{"q":"Which scheduling algorithm is optimal for average waiting time but needs burst times in advance?","choices":["FCFS","Round Robin","SJF","Priority scheduling"],"answer":2,"why":"SJF (shortest job first) gives the optimal average waiting time, but it needs burst times, which are usually only estimated."}]}
```

```kio-flashcards
{"cards":[{"front":"What is a deadlock?","back":"A set of processes where each is blocked, waiting for a resource held by another process in the set."},{"front":"Name the four Coffman conditions.","back":"Mutual exclusion, hold and wait, no preemption, circular wait. All four must hold at once."},{"front":"What does the mnemonic 'My Hostel Never Closes' stand for?","back":"Mutual exclusion, Hold and wait, No preemption, Circular wait."},{"front":"What are the three ways to handle deadlocks?","back":"Prevention (break one condition), avoidance (Banker's algorithm), detection and recovery (wait-for graph, kill or preempt)."},{"front":"How is Need calculated in the Banker's algorithm?","back":"Need = Max − Allocation."},{"front":"What is a safe state?","back":"A state where some safe sequence exists in which every process can get its Need from Available, finish, and release its Allocation."},{"front":"What is turnaround time?","back":"Completion time − arrival time."},{"front":"What is waiting time?","back":"Turnaround time − burst time."},{"front":"What is the convoy effect?","back":"In FCFS, a long process at the front makes many short processes wait a long time."}]}
```
