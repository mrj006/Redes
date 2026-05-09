package auth

type User struct {
	User   string `json:"user"`
	Pass   string `json:"pass"`
	Cookie string `json:"cookie"`
}
