#include <algorithm>
#include <array>
#include <chrono>
#include <cstddef>
#include <cstdlib>
#include <iostream>
#include <limits>
#include <random>
#include <sstream>
#include <string>
#include <utility>
#include <vector>

#include <curses.h>

namespace {

constexpr int kRows = 24;
constexpr int kColumns = 80;
constexpr int kCellCount = kRows * kColumns;
constexpr int kEmpty = -1;
constexpr int kProducerCycleLength = 4;
constexpr int kStarvationLimit = 4;
constexpr auto kTurnDuration = std::chrono::milliseconds(500);

enum class Species {
    Producer,
    Consumer,
};

struct Creature {
    Species species;
    int row;
    int column;
    int timer = 0;
    bool alive = true;
};

struct Position {
    int row;
    int column;
};

class Simulation {
public:
    Simulation(int producerCount, int consumerCount)
        : grid_(kRows, std::vector<int>(kColumns, kEmpty)),
          random_(std::random_device{}()) {
        std::vector<int> cells(kCellCount);
        for (int i = 0; i < kCellCount; ++i) {
            cells[static_cast<std::size_t>(i)] = i;
        }
        std::shuffle(cells.begin(), cells.end(), random_);

        int nextCell = 0;
        for (int i = 0; i < producerCount; ++i) {
            const Position position = positionFor(cells[static_cast<std::size_t>(nextCell++)]);
            addCreature(Species::Producer, position);
        }
        for (int i = 0; i < consumerCount; ++i) {
            const Position position = positionFor(cells[static_cast<std::size_t>(nextCell++)]);
            addCreature(Species::Consumer, position);
        }
    }

    void step() {
        std::vector<int> producerTurn;
        std::vector<int> consumerTurn;
        producerTurn.reserve(creatures_.size());
        consumerTurn.reserve(creatures_.size());

        // Freeze the turn order before anyone acts. New creatures are absent
        // from both lists, so they cannot act until the following time unit.
        for (std::size_t i = 0; i < creatures_.size(); ++i) {
            if (!creatures_[i].alive) {
                continue;
            }
            if (creatures_[i].species == Species::Producer) {
                producerTurn.push_back(static_cast<int>(i));
            } else {
                consumerTurn.push_back(static_cast<int>(i));
            }
        }

        for (const int id : producerTurn) {
            if (creatures_[static_cast<std::size_t>(id)].alive) {
                actAsProducer(id);
            }
        }
        for (const int id : consumerTurn) {
            if (creatures_[static_cast<std::size_t>(id)].alive) {
                actAsConsumer(id);
            }
        }

        compactAndRebuildGrid();
        ++time_;
    }

    std::size_t producerCount() const {
        return static_cast<std::size_t>(std::count_if(
            creatures_.begin(), creatures_.end(), [](const Creature& creature) {
                return creature.species == Species::Producer;
            }));
    }

    std::size_t consumerCount() const {
        return static_cast<std::size_t>(std::count_if(
            creatures_.begin(), creatures_.end(), [](const Creature& creature) {
                return creature.species == Species::Consumer;
            }));
    }

    unsigned long long time() const {
        return time_;
    }

    char cellSymbol(int row, int column) const {
        const int id = grid_[static_cast<std::size_t>(row)][static_cast<std::size_t>(column)];
        if (id == kEmpty) {
            return '.';
        }
        return creatures_[static_cast<std::size_t>(id)].species == Species::Producer ? 'P' : 'C';
    }

private:
    std::vector<std::vector<int>> grid_;
    std::vector<Creature> creatures_;
    std::mt19937 random_;
    unsigned long long time_ = 0;

    static Position positionFor(int cell) {
        return {cell / kColumns, cell % kColumns};
    }

    int addCreature(Species species, Position position) {
        const int id = static_cast<int>(creatures_.size());
        creatures_.push_back({species, position.row, position.column});
        grid_[static_cast<std::size_t>(position.row)][static_cast<std::size_t>(position.column)] = id;
        return id;
    }

    std::vector<Position> neighborsOf(const Creature& creature) const {
        std::vector<Position> positions;
        positions.reserve(8);
        for (int rowOffset = -1; rowOffset <= 1; ++rowOffset) {
            for (int columnOffset = -1; columnOffset <= 1; ++columnOffset) {
                if (rowOffset == 0 && columnOffset == 0) {
                    continue;
                }
                const int row = creature.row + rowOffset;
                const int column = creature.column + columnOffset;
                if (row >= 0 && row < kRows && column >= 0 && column < kColumns) {
                    positions.push_back({row, column});
                }
            }
        }
        return positions;
    }

    std::vector<Position> emptyNeighborsOf(const Creature& creature) const {
        std::vector<Position> empty;
        for (const Position position : neighborsOf(creature)) {
            if (grid_[static_cast<std::size_t>(position.row)][static_cast<std::size_t>(position.column)]
                == kEmpty) {
                empty.push_back(position);
            }
        }
        return empty;
    }

    Position choosePosition(const std::vector<Position>& positions) {
        std::uniform_int_distribution<std::size_t> pick(0, positions.size() - 1);
        return positions[pick(random_)];
    }

    void moveCreature(int id, Position destination) {
        Creature& creature = creatures_[static_cast<std::size_t>(id)];
        grid_[static_cast<std::size_t>(creature.row)][static_cast<std::size_t>(creature.column)] = kEmpty;
        creature.row = destination.row;
        creature.column = destination.column;
        grid_[static_cast<std::size_t>(creature.row)][static_cast<std::size_t>(creature.column)] = id;
    }

    void actAsProducer(int id) {
        Creature& producer = creatures_[static_cast<std::size_t>(id)];
        producer.timer = (producer.timer + 1) % kProducerCycleLength;
        const std::vector<Position> empty = emptyNeighborsOf(producer);

        if (producer.timer == 0) {
            // The fourth action in each cycle is a breeding attempt instead
            // of movement. With no open in-bounds neighbor, both are skipped.
            if (!empty.empty()) {
                addCreature(Species::Producer, choosePosition(empty));
            }
            return;
        }

        if (!empty.empty()) {
            moveCreature(id, choosePosition(empty));
        }
    }

    void actAsConsumer(int id) {
        Creature& consumer = creatures_[static_cast<std::size_t>(id)];
        const std::vector<Position> neighbors = neighborsOf(consumer);
        std::vector<Position> possibleMoves;
        std::vector<Position> adjacentProducers;
        possibleMoves.reserve(neighbors.size());
        adjacentProducers.reserve(neighbors.size());

        for (const Position position : neighbors) {
            const int occupant = grid_[static_cast<std::size_t>(position.row)]
                                     [static_cast<std::size_t>(position.column)];
            if (occupant == kEmpty) {
                possibleMoves.push_back(position);
            } else if (creatures_[static_cast<std::size_t>(occupant)].species == Species::Producer) {
                adjacentProducers.push_back(position);
            }
        }

        std::vector<Position> choices = possibleMoves;
        choices.insert(choices.end(), adjacentProducers.begin(), adjacentProducers.end());
        if (!choices.empty()) {
            const Position destination = choosePosition(choices);
            const int target = grid_[static_cast<std::size_t>(destination.row)]
                                   [static_cast<std::size_t>(destination.column)];
            if (target != kEmpty) {
                // Predation happens before reproduction: the consumer takes
                // the prey's cell, then checks its new neighboring cells.
                creatures_[static_cast<std::size_t>(target)].alive = false;
                consumer.timer = 0;
                moveCreature(id, destination);

                const std::vector<Position> empty = emptyNeighborsOf(consumer);
                if (!empty.empty()) {
                    addCreature(Species::Consumer, choosePosition(empty));
                }
                return;
            }
            moveCreature(id, destination);
        }

        // Moving to an empty cell is not feeding. A fourth consecutive
        // action without a meal removes the consumer after its action.
        ++consumer.timer;
        if (consumer.timer >= kStarvationLimit) {
            consumer.alive = false;
            grid_[static_cast<std::size_t>(consumer.row)]
                 [static_cast<std::size_t>(consumer.column)] = kEmpty;
        }
    }

    void compactAndRebuildGrid() {
        std::vector<Creature> survivors;
        survivors.reserve(creatures_.size());
        for (const Creature& creature : creatures_) {
            if (creature.alive) {
                survivors.push_back(creature);
            }
        }

        for (auto& row : grid_) {
            std::fill(row.begin(), row.end(), kEmpty);
        }
        creatures_ = std::move(survivors);
        for (std::size_t i = 0; i < creatures_.size(); ++i) {
            const Creature& creature = creatures_[i];
            grid_[static_cast<std::size_t>(creature.row)][static_cast<std::size_t>(creature.column)] =
                static_cast<int>(i);
        }
    }
};

bool parseCount(const std::string& line, int& value) {
    std::istringstream input(line);
    long long parsed = 0;
    char extra = '\0';
    if (!(input >> parsed) || (input >> extra) || parsed < 0 || parsed > kCellCount) {
        return false;
    }
    value = static_cast<int>(parsed);
    return true;
}

bool readInitialCounts(int& producers, int& consumers) {
    while (true) {
        std::string line;
        std::cout << "請輸入生產者數量（0–1920）：";
        if (!std::getline(std::cin, line)) {
            return false;
        }
        if (!parseCount(line, producers)) {
            std::cout << "請輸入 0 到 1920 之間的整數。\n";
            continue;
        }

        std::cout << "請輸入消費者數量（0–1920）：";
        if (!std::getline(std::cin, line)) {
            return false;
        }
        if (!parseCount(line, consumers)) {
            std::cout << "請輸入 0 到 1920 之間的整數。\n";
            continue;
        }
        if (producers + consumers > kCellCount) {
            std::cout << "兩種生物總數不可超過 1920，請重新輸入。\n";
            continue;
        }
        return true;
    }
}

void draw(const Simulation& simulation, bool paused) {
    int rows = 0;
    int columns = 0;
    getmaxyx(stdscr, rows, columns);
    erase();

    if (rows < kRows + 2 || columns < kColumns) {
        const std::string message = "Terminal needs at least 26 rows and 80 columns. Please resize it.";
        if (rows > 0 && columns > 1) {
            mvaddnstr(0, 0, message.c_str(), std::min(columns - 1, static_cast<int>(message.size())));
        }
        refresh();
        return;
    }

    std::ostringstream status;
    status << "Time: " << simulation.time() << "  Producers: " << simulation.producerCount()
           << "  Consumers: " << simulation.consumerCount();
    if (paused) {
        status << "  [PAUSED]";
    }
    const std::string statusLine = status.str();
    mvaddnstr(0, 0, statusLine.c_str(), kColumns - 1);

    std::array<char, kColumns + 1> line{};
    line[kColumns] = '\0';
    for (int row = 0; row < kRows; ++row) {
        for (int column = 0; column < kColumns; ++column) {
            line[static_cast<std::size_t>(column)] = simulation.cellSymbol(row, column);
        }
        mvaddnstr(row + 1, 0, line.data(), kColumns);
    }

    const std::string controls = "P:producer C:consumer .:empty   Space/P:pause   Q/Esc:quit";
    mvaddnstr(kRows + 1, 0, controls.c_str(), kColumns - 1);
    refresh();
}

class CursesSession {
public:
    CursesSession() : active_(initscr() != nullptr) {
        if (active_) {
            cbreak();
            noecho();
            keypad(stdscr, TRUE);
            curs_set(0);
        }
    }

    ~CursesSession() {
        if (active_) {
            endwin();
        }
    }

    bool active() const {
        return active_;
    }

private:
    bool active_;
};

}  // namespace

int main() {
    int producerCount = 0;
    int consumerCount = 0;
    if (!readInitialCounts(producerCount, consumerCount)) {
        return 0;
    }

    Simulation simulation(producerCount, consumerCount);
    CursesSession curses;
    if (!curses.active()) {
        std::cerr << "Unable to initialize the curses screen.\n";
        return 1;
    }

    bool paused = false;
    bool running = true;
    auto nextTurn = std::chrono::steady_clock::now() + kTurnDuration;
    timeout(50);
    draw(simulation, paused);

    while (running) {
        const int key = getch();
        if (key == 'q' || key == 'Q' || key == 27) {
            running = false;
            continue;
        }
        if (key == 'p' || key == 'P' || key == ' ') {
            paused = !paused;
            nextTurn = std::chrono::steady_clock::now() + kTurnDuration;
            draw(simulation, paused);
        }

        const auto now = std::chrono::steady_clock::now();
        if (!paused && now >= nextTurn) {
            simulation.step();
            nextTurn = now + kTurnDuration;
            draw(simulation, paused);
        }
    }

    return 0;
}
