CC      = gcc
CFLAGS  = -std=gnu11 -Wall -Wextra -pthread -I.
LDFLAGS = -pthread -lcurl

TARGET  = health_checker
SRCS    = main.c thread_pool.c fetcher.c checker.c reporter.c cJSON.c
OBJS    = $(SRCS:.c=.o)

# Pinned cJSON release for reproducibility
CJSON_VERSION = v1.7.18
CJSON_BASE    = https://raw.githubusercontent.com/DaveGamble/cJSON/$(CJSON_VERSION)

.PHONY: all clean distclean test test-clean test_thread_pool test_fetcher test_checker test_main

all: $(TARGET)

$(TARGET): $(OBJS)
	$(CC) $(CFLAGS) -o $@ $^ $(LDFLAGS)

# --- per-file compile rules with explicit header deps ---

main.o: main.c check_def.h thread_pool.h fetcher.h checker.h
	$(CC) $(CFLAGS) -c -o $@ $<

thread_pool.o: thread_pool.c thread_pool.h
	$(CC) $(CFLAGS) -c -o $@ $<

fetcher.o: fetcher.c fetcher.h check_def.h cJSON.h
	$(CC) $(CFLAGS) -c -o $@ $<

checker.o: checker.c checker.h check_def.h reporter.h
	$(CC) $(CFLAGS) -c -o $@ $<

reporter.o: reporter.c reporter.h cJSON.h
	$(CC) $(CFLAGS) -c -o $@ $<

# Compile third-party cJSON without strict-warning flags
cJSON.o: cJSON.c cJSON.h
	$(CC) -std=gnu11 -O2 -c -o $@ $<

# --- download cJSON if not present ---

cJSON.h:
	@echo "Downloading cJSON $(CJSON_VERSION) header..."
	curl -fsSL -o $@ $(CJSON_BASE)/cJSON.h

cJSON.c: cJSON.h
	@echo "Downloading cJSON $(CJSON_VERSION) source..."
	curl -fsSL -o $@ $(CJSON_BASE)/cJSON.c

# --- cleanup ---

clean:
	rm -f $(TARGET) $(OBJS)

distclean: clean
	rm -f cJSON.h cJSON.c

# --- pruebas unitarias (no corren en el Dockerfile) ---

test_thread_pool: test_thread_pool.c thread_pool.o test_runner.h
	$(CC) $(CFLAGS) -o $@ test_thread_pool.c thread_pool.o $(LDFLAGS)

test_fetcher: test_fetcher.c cJSON.h cJSON.c test_runner.h
	$(CC) $(CFLAGS) -o $@ test_fetcher.c $(LDFLAGS)

test_checker: test_checker.c cJSON.h cJSON.c test_runner.h
	$(CC) $(CFLAGS) -o $@ test_checker.c $(LDFLAGS)

# test_main linkea los .o del proyecto para resolver simbolos de main.c
test_main: test_main.c thread_pool.o fetcher.o checker.o reporter.o cJSON.o test_runner.h
	$(CC) $(CFLAGS) -o $@ test_main.c thread_pool.o fetcher.o checker.o reporter.o cJSON.o $(LDFLAGS)

test: test_thread_pool test_fetcher test_checker test_main
	./test_thread_pool && ./test_fetcher && ./test_checker && ./test_main

test-clean:
	rm -f test_thread_pool test_fetcher test_checker test_main
