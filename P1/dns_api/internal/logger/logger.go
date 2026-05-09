package logger

import (
	"fmt"
	"log"
	"time"
)

func LogError(err error) {
	message := "E\t" + err.Error()
	writeLog(message, 2)
}

func LogInfo(message string) {
	message = "I\t" + message
	writeLog(message, 1)
}

func writeLog(message string, console uint8) {
	timestamp := time.Now().Format(time.RFC3339)
	message = fmt.Sprintf("%s\t%s", timestamp, message)

	switch console {
	case 1:
		fmt.Println(message)
	default:
		log.Println(message)
	}
}
